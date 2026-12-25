// dsh-prompt-sparkle 功能测试：编解码往返 / 润色流组装 / 命令分支。
// 运行：npm test（先 build，再 node --test tests/）

import test from "node:test";
import assert from "node:assert/strict";

import {
  encodeDraft,
  decodeDraft,
  runSparkle,
  handleSparkleCommand,
  SparkleError,
  SPARKLE_SYSTEM_PROMPT,
  SPARKLE_MAX_TOKENS,
  SUGGEST_SYSTEM_PROMPT,
  SUGGEST_MAX_TOKENS,
  SUGGEST_MAX_CHARS,
  SUGGEST_COMMAND_NAME,
  extractSuggestContext,
  normalizeSuggestion,
  handleSuggestCommand,
} from "../lib/index.js";

// ---------- 测试替身 ----------

/** 录制请求并回放固定 chunk 脚本的最小 llm seam。 */
function fakeLlm(script) {
  const requests = [];
  return {
    requests,
    stream: async function* (options) {
      requests.push(options);
      for (const chunk of script) yield chunk;
    },
  };
}

function textScript(text) {
  return [
    { type: "block-start", index: 0, blockType: "text" },
    { type: "text-delta", index: 0, text: text.slice(0, Math.ceil(text.length / 2)) },
    { type: "text-delta", index: 0, text: text.slice(Math.ceil(text.length / 2)) },
    { type: "block-end", index: 0, block: { type: "text", text } },
    { type: "finish", reason: { kind: "stop" } },
  ];
}

const AGENT = { options: { provider: "current-route", model: "current-model" } };
const SIGNAL = new AbortController().signal;

// ---------- encodeDraft / decodeDraft ----------

test("编解码往返保持中文、换行与 emoji", () => {
  const draft = "帮我修复登录 bug\n第二步：写测试 🐛";
  assert.equal(decodeDraft(encodeDraft(draft)), draft);
});

test("decodeDraft 拒绝空白与无效输入", () => {
  assert.throws(() => decodeDraft(""), SparkleError);
  assert.throws(() => decodeDraft("   "), SparkleError);
});

// ---------- runSparkle ----------

test("runSparkle 拼接文本块并回传请求参数", async () => {
  const llm = fakeLlm(textScript("重写后的提示词"));
  const text = await runSparkle(llm, "current-route", "current-model", "原始草稿", SIGNAL);
  assert.equal(text, "重写后的提示词");
  assert.equal(llm.requests.length, 1);
  const options = llm.requests[0];
  assert.equal(options.provider, "current-route");
  assert.equal(options.model, "current-model");
  assert.equal(options.system, SPARKLE_SYSTEM_PROMPT);
  assert.equal(options.maxTokens, SPARKLE_MAX_TOKENS);
  assert.equal(options.messages.length, 1);
  assert.equal(options.messages[0].role, "user");
  assert.equal(options.messages[0].content[0].text, "原始草稿");
});

test("runSparkle 用一次性 user 输入形状（无 id / source），兼容 0.1.x 与 0.2.x", async () => {
  const llm = fakeLlm(textScript("x"));
  await runSparkle(llm, "p", "m", "草稿", SIGNAL);
  const message = llm.requests[0].messages[0];
  // dsh 0.2.x 的 GenerateOptions.messages 允许 hand-built one-shot 输入；
  // 两个版本的 LlmRuntime.forAdapter 都只在 role === "assistant" 时读 source，
  // 因此 user 消息不带 source 在两个家族都安全（0.1.x 旧代码同样提前返回）。
  assert.equal(message.source, undefined);
  assert.equal(message.id, undefined);
  assert.deepEqual(Object.keys(message).sort(), ["content", "role"]);
  assert.deepEqual(message.content, [{ type: "text", text: "草稿" }]);
});

test("runSparkle 把 max-tokens 终止翻成错误", async () => {
  const llm = fakeLlm([
    { type: "block-start", index: 0, blockType: "text" },
    { type: "text-delta", index: 0, text: "trunc" },
    { type: "finish", reason: { kind: "max-tokens" } },
  ]);
  await assert.rejects(
    () => runSparkle(llm, "p", "m", "draft", SIGNAL),
    SparkleError,
  );
});

test("runSparkle 拒绝空文本输出", async () => {
  const llm = fakeLlm([{ type: "finish", reason: { kind: "stop" } }]);
  await assert.rejects(
    () => runSparkle(llm, "p", "m", "draft", SIGNAL),
    SparkleError,
  );
});

// ---------- handleSparkleCommand ----------

test("handleSparkleCommand：非法参数返回 error 结果", async () => {
  const llm = fakeLlm(textScript("x"));
  const result = await handleSparkleCommand(AGENT, "  ", llm, SIGNAL);
  assert.equal(result.kind, "error");
  assert.equal(llm.requests.length, 0);
});

test("handleSparkleCommand：会话无模型路由返回 error 结果", async () => {
  const unrouted = { options: {} };
  const llm = fakeLlm(textScript("x"));
  const result = await handleSparkleCommand(unrouted, encodeDraft("draft"), llm, SIGNAL);
  assert.equal(result.kind, "error");
  assert.match(result.text, /没有选定的模型路由/);
  assert.equal(llm.requests.length, 0);
});

test("handleSparkleCommand：成功路径返回润色文本", async () => {
  const llm = fakeLlm(textScript("更清晰的提示词"));
  const result = await handleSparkleCommand(
    AGENT,
    encodeDraft("帮我修 bug"),
    llm,
    SIGNAL,
  );
  assert.deepEqual(result, { kind: "success", text: "更清晰的提示词" });
});

test("handleSparkleCommand：流失败翻译成 error 结果", async () => {
  const llm = {
    stream: async function* () {
      yield { type: "finish", reason: { kind: "error", failure: { message: "route down" } } };
    },
  };
  const result = await handleSparkleCommand(AGENT, encodeDraft("draft"), llm, SIGNAL);
  assert.equal(result.kind, "error");
  assert.equal(result.text, "模型服务暂时不可用，请稍后重试");
  assert.doesNotMatch(result.text, /route down/);
});

test("handleSparkleCommand：支持多风格预设参数与自定义提示词", async () => {
  const llm = fakeLlm(textScript("结构化提示词"));
  const result = await handleSparkleCommand(
    AGENT,
    encodeDraft("帮我写一个网页") + " structured",
    llm,
    SIGNAL,
  );
  assert.equal(result.kind, "success");
  assert.equal(llm.requests.length, 1);
  assert.match(llm.requests[0].system, /structured prompt/i);

  // 测试自定义配置覆盖
  const customLlm = fakeLlm(textScript("自定义输出"));
  await handleSparkleCommand(
    AGENT,
    encodeDraft("测试草稿"),
    customLlm,
    SIGNAL,
    { customPrompt: "Custom System Prompt", temperature: 0.1, maxTokens: 2048 },
  );
  assert.equal(customLlm.requests[0].system, "Custom System Prompt");
  assert.equal(customLlm.requests[0].temperature, 0.1);
  assert.equal(customLlm.requests[0].maxTokens, 2048);
});

test("handleSparkleCommand：拒绝越界或格式错误的客户端 options", async () => {
  const invalidOptions = [
    { timeoutMs: -1 },
    { temperature: 2 },
    { maxTokens: 1000000 },
    { fastModel: { provider: "", model: "model" } },
    { customPrompt: "x".repeat(20001) },
  ];
  for (const options of invalidOptions) {
    const llm = fakeLlm(textScript("不应调用"));
    const encoded = Buffer.from(JSON.stringify(options), "utf8").toString("base64");
    const result = await handleSparkleCommand(
      AGENT,
      encodeDraft("草稿") + " standard " + encoded,
      llm,
      SIGNAL,
    );
    assert.equal(result.kind, "error");
    assert.equal(llm.requests.length, 0);
  }
});

test("handleSparkleCommand：拒绝非规范 Base64 和超长草稿", async () => {
  const llm = fakeLlm(textScript("不应调用"));
  const malformed = await handleSparkleCommand(AGENT, "%%%", llm, SIGNAL);
  assert.equal(malformed.kind, "error");

  const oversized = await handleSparkleCommand(
    AGENT,
    encodeDraft("x".repeat(100001)),
    llm,
    SIGNAL,
  );
  assert.equal(oversized.kind, "error");
  assert.equal(llm.requests.length, 0);
});

test("handleSparkleCommand：不向用户回显底层供应商错误细节", async () => {
  const llm = fakeLlm([
    { type: "finish", reason: { kind: "error", error: { message: "secret-token=abc endpoint=https://private" } } },
  ]);
  const result = await handleSparkleCommand(AGENT, encodeDraft("draft"), llm, SIGNAL);
  assert.equal(result.kind, "error");
  assert.doesNotMatch(result.text, /secret-token|private/);
});

test("handleSparkleCommand：支持客户端 options Base64 动态覆盖与极速模型路由", async () => {
  const llm = fakeLlm(textScript("极速润色结果"));
  const clientOpts = {
    temperature: 0.15,
    maxTokens: 512,
    fastModel: { provider: "fast-provider", model: "fast-model" },
    customPrompt: "Fast Route Prompt",
  };
  const optsB64 = Buffer.from(JSON.stringify(clientOpts), "utf8").toString("base64");

  const result = await handleSparkleCommand(
    AGENT, // AGENT 本身提供的是 current-route / current-model
    encodeDraft("草稿内容") + " standard " + optsB64,
    llm,
    SIGNAL,
  );

  assert.equal(result.kind, "success");
  assert.equal(result.text, "极速润色结果");
  assert.equal(llm.requests.length, 1);
  // 验证极速模型路由生效
  assert.equal(llm.requests[0].provider, "fast-provider");
  assert.equal(llm.requests[0].model, "fast-model");
  assert.equal(llm.requests[0].temperature, 0.15);
  assert.equal(llm.requests[0].maxTokens, 512);
  assert.equal(llm.requests[0].system, "Fast Route Prompt");
});

test("handleSparkleCommand：取消信号透传而非翻译", async () => {
  const controller = new AbortController();
  controller.abort();
  // 真实 LlmRuntime 尊重 signal：进入流之前即以 signal.reason 拒绝。
  const llm = {
    stream: async function* (options) {
      if (options.signal.aborted) throw options.signal.reason;
      yield* textScript("x");
    },
  };
  await assert.rejects(
    () => handleSparkleCommand(AGENT, encodeDraft("draft"), llm, controller.signal),
  );
});

// ---------- 后续建议（/sparkle-suggest） ----------

const CONVERSATION = [
  { role: "system", content: [{ type: "text", text: "sys" }] },
  { role: "user", content: [{ type: "text", text: "帮我写一个排序函数" }] },
  { role: "assistant", content: [{ type: "text", text: "这是快速排序的实现：\nfunction sort() {}" }] },
  { role: "tool", content: [{ type: "text", text: "tool output" }] },
];

function agentWithMessages(messages) {
  return { options: AGENT.options, session: { deriveMessages: () => messages } };
}

test("后续建议命令名是小写合法的 sparkle-suggest", () => {
  assert.equal(SUGGEST_COMMAND_NAME, "sparkle-suggest");
  assert.match(SUGGEST_COMMAND_NAME, /^[a-z][a-z0-9_-]*$/);
});

test("extractSuggestContext：只保留 user/assistant 文本并带角色前缀", () => {
  const context = extractSuggestContext(agentWithMessages(CONVERSATION));
  assert.match(context, /^User: 帮我写一个排序函数/);
  assert.match(context, /Assistant: 这是快速排序的实现/);
  assert.doesNotMatch(context, /sys|tool output/);
});

test("extractSuggestContext：跳过非文本块，最多取最近 4 条并截断长度", () => {
  const messages = [
    { role: "user", content: [{ type: "text", text: "最早的问题" }] },
    { role: "assistant", content: [{ type: "tool-call", name: "x" }] },
    { role: "user", content: [{ type: "text", text: "第二轮" }] },
    { role: "assistant", content: [{ type: "text", text: "第二轮回答" }] },
    { role: "user", content: [{ type: "text", text: "第三轮" }] },
    { role: "assistant", content: [{ type: "text", text: "y".repeat(9000) }] },
  ];
  const context = extractSuggestContext(agentWithMessages(messages));
  assert.ok(context.length <= 6000, `context length ${context.length}`);
  assert.ok(!context.includes("最早的问题"));
  assert.ok(!context.includes("第二轮回答"));
  assert.ok(context.endsWith("y".repeat(10)));

  // 兼容兜底：session 只暴露 messages 数组
  assert.equal(extractSuggestContext({ session: { messages: CONVERSATION } }), extractSuggestContext(agentWithMessages(CONVERSATION)));
  assert.equal(extractSuggestContext({ session: {} }), "");
  assert.equal(extractSuggestContext({ session: { deriveMessages: () => { throw new Error("boom"); } } }), "");
});

test("normalizeSuggestion：提取单行、去标签/列表符/包裹引号并限长", () => {
  assert.equal(normalizeSuggestion('“能再解释一下快排的最坏情况吗？”'), "能再解释一下快排的最坏情况吗？");
  assert.equal(normalizeSuggestion('Suggestion: 继续优化一下时间复杂度\n第二行解释'), "继续优化一下时间复杂度");
  assert.equal(normalizeSuggestion('建议：\n- 可以补充一个边界用例'), "可以补充一个边界用例");
  assert.equal(normalizeSuggestion('  "Next, add unit tests."  '), "Next, add unit tests.");
  assert.equal(normalizeSuggestion("```\n给出完整示例\n```"), "给出完整示例");
  assert.equal(normalizeSuggestion("   \n\n"), "");
  const long = normalizeSuggestion("长".repeat(SUGGEST_MAX_CHARS + 20));
  assert.equal(long.length, SUGGEST_MAX_CHARS + 1);
  assert.ok(long.endsWith("…"));
});

test("handleSuggestCommand：成功路径返回整理后的建议，使用独立 one-shot 请求", async () => {
  const llm = fakeLlm(textScript('"接下来可以加上边界情况的测试吗？"'));
  const result = await handleSuggestCommand(agentWithMessages(CONVERSATION), llm, SIGNAL);
  assert.deepEqual(result, { kind: "success", text: "接下来可以加上边界情况的测试吗？" });
  assert.equal(llm.requests.length, 1);
  const request = llm.requests[0];
  assert.equal(request.provider, "current-route");
  assert.equal(request.model, "current-model");
  assert.equal(request.system, SUGGEST_SYSTEM_PROMPT);
  assert.equal(request.maxTokens, SUGGEST_MAX_TOKENS);
  assert.equal(request.messages.length, 1);
  assert.equal(request.messages[0].role, "user");
  assert.match(request.messages[0].content[0].text, /帮我写一个排序函数/);
  assert.equal(request.messages[0].source, undefined);
});

test("handleSuggestCommand：无对话内容/无模型路由/流失败返回 error，不泄漏底层细节", async () => {
  const llm = fakeLlm(textScript("x"));
  const empty = await handleSuggestCommand(agentWithMessages([]), llm, SIGNAL);
  assert.equal(empty.kind, "error");
  assert.equal(llm.requests.length, 0);

  const noRoute = await handleSuggestCommand(
    { options: {}, session: { deriveMessages: () => CONVERSATION } },
    llm,
    SIGNAL,
  );
  assert.equal(noRoute.kind, "error");
  assert.match(noRoute.text, /没有选定的模型路由/);
  assert.equal(llm.requests.length, 0);

  const failing = {
    stream: async function* () {
      yield { type: "finish", reason: { kind: "error", failure: { message: "provider secret" } } };
    },
  };
  const failed = await handleSuggestCommand(agentWithMessages(CONVERSATION), failing, SIGNAL);
  assert.equal(failed.kind, "error");
  assert.equal(failed.text, "模型服务暂时不可用，请稍后重试");
  assert.doesNotMatch(failed.text, /provider secret/);

  const truncated = fakeLlm([
    { type: "block-start", index: 0, blockType: "text" },
    { type: "text-delta", index: 0, text: "半句" },
    { type: "finish", reason: { kind: "max-tokens" } },
  ]);
  const cut = await handleSuggestCommand(agentWithMessages(CONVERSATION), truncated, SIGNAL);
  assert.equal(cut.kind, "error");
  assert.equal(cut.text, "建议输出超过 token 上限，请稍后重试");

  const throwing = {
    stream: async function* () {
      throw new Error("socket hang up: provider secret");
    },
  };
  const crashed = await handleSuggestCommand(agentWithMessages(CONVERSATION), throwing, SIGNAL);
  assert.equal(crashed.kind, "error");
  assert.equal(crashed.text, "生成建议失败，请稍后重试");
  assert.doesNotMatch(crashed.text, /provider secret/);
});

test("handleSuggestCommand：输出预算留足推理模型的思考开销", () => {
  assert.ok(SUGGEST_MAX_TOKENS >= 1024, `SUGGEST_MAX_TOKENS=${SUGGEST_MAX_TOKENS}`);
});

test("handleSuggestCommand：支持极速模型路由，取消信号透传", async () => {
  const llm = fakeLlm(textScript("下一步做什么？"));
  await handleSuggestCommand(agentWithMessages(CONVERSATION), llm, SIGNAL, {
    fastModel: { provider: "fast-provider", model: "fast-model" },
  });
  assert.equal(llm.requests[0].provider, "fast-provider");
  assert.equal(llm.requests[0].model, "fast-model");

  const controller = new AbortController();
  controller.abort();
  const aborted = {
    stream: async function* (options) {
      if (options.signal.aborted) throw options.signal.reason;
      yield* textScript("x");
    },
  };
  await assert.rejects(
    () => handleSuggestCommand(agentWithMessages(CONVERSATION), aborted, controller.signal),
  );
});
