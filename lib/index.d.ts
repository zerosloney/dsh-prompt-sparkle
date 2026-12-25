/**
 * dsh-prompt-sparkle 插件入口：注册 /sparkle 命令。
 *
 * 架构：Cordis 类插件（Service 形态）。依赖 harness 的 `commands`（命令
 * 注册表）与 `llm`（模型流）两个核心 seam。命令不做 inbox 注入——润色
 * 结果通过 CommandResult 原路返回给发起调用的浏览器半边，写回 composer
 * 草稿，不进模型上下文。`recordInput: false`：草稿的 base64 不落会话
 * 日志（`command/done` 仍记录润色结果的摘要性全文，见 README）。
 *
 * 浏览器半边（lib/client.js）用 `ctx.remote.commands.execute(sessionId,
 * '/sparkle <base64>', [])` 程序化调用本命令。
 *
 * 跨版本兼容（0.1.0-rc.7 ~ 0.2.x）：
 * - host 侧 seam（commands.register / CommandInvocation / CommandResult /
 *   agent.options / LlmRuntime.stream / BlockAssembler / cordis Service）
 *   在 0.1.x 与 0.2.x 源码级一致，无需分支。
 * - 一次性润色请求的 user 消息用 `RequestUserInput` 形状（仅 role +
 *   content，无 id、无 source）。dsh 0.2.x 起 `MessageSourceMap` 不再
 *   提供共享的 `plugin` kind，且 0.2.x 的 GenerateOptions.messages 明确
 *   允许"hand-built one-shot"输入；两个版本的 LlmRuntime.forAdapter 都
 *   在 `message.role !== "assistant"` 处提前返回，不会读取 user 消息的
 *   source，因此该形状在 0.1.x 与 0.2.x 运行时均可安全工作。
 */
import { Context, Service } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import type { CommandResult } from "@deepseek-ai/dsh-commands";
import type { Agent } from "@deepseek-ai/dsh-agent";
export { detectHarnessVersion, describeHarness, familyOf, compareVersions } from "./harness-version.js";
import type { LlmRuntime } from "@deepseek-ai/dsh-llm";
export type SparkleStyle = "standard" | "structured" | "english" | "cot";
/** 重写指令预设集：针对不同场景的提示词优化策略。 */
export declare const STYLE_PROMPTS: Record<SparkleStyle, string>;
export declare const SPARKLE_SYSTEM_PROMPT: string;
/** 单次润色的输出 token 上限。 */
export declare const SPARKLE_MAX_TOKENS = 1024;
/** 单次润色的端到端超时（毫秒）。 */
export declare const SPARKLE_TIMEOUT_MS = 15000;
export declare const COMMAND_NAME = "sparkle";
/** 后续建议命令名：读取当前会话最近对话，生成一句可接着发送的建议。 */
export declare const SUGGEST_COMMAND_NAME = "sparkle-suggest";
/**
 * 后续建议的输出 token 上限与最大字数。
 * 推理模型会把思考计入输出预算：实测 96 时思考阶段即耗尽预算（finish=length、
 * 正文为空），因此给到 1024；按实际用量计费，上限只防跑飞。
 */
export declare const SUGGEST_MAX_TOKENS = 1024;
export declare const SUGGEST_MAX_CHARS = 160;
/** 后续建议的系统提示词：只输出一句用户口吻、可直接发送的话。 */
export declare const SUGGEST_SYSTEM_PROMPT: string;
export interface FastModelConfig {
    provider?: string;
    model?: string;
}
/** 插件配置 Schema：供 DSH 设置面板及运行期定制。 */
export interface Config {
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
    defaultStyle?: SparkleStyle;
    customPrompt?: string;
    fastModel?: FastModelConfig;
}
export declare const Config: z<Config>;
/** 客户端单次调用可附带的动态覆盖参数（通过 base64 JSON 传输）。 */
export interface SparkleOptions {
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
    fastModel?: {
        provider?: string;
        model?: string;
    };
    customPrompt?: string;
}
export declare function decodeOptions(raw?: string): SparkleOptions | undefined;
/** 浏览器半边可依赖的 wire 编码（标准 base64，无空白）。 */
export declare function encodeDraft(text: string): string;
/** 解码命令参数里的 base64 草稿；非法或空白输入抛 SparkleError。 */
export declare function decodeDraft(raw: string): string;
/** 润色失败的统一错误（message 直接面向用户）。 */
export declare class SparkleError extends Error {
}
/**
 * 用指定路由跑一次独立的润色流，返回拼接后的纯文本。
 *
 * 草稿以 `RequestUserInput` 形状进 request（仅 role + content）：这是
 * dsh 0.2.x 为"hand-built one-shot"显式设计的形状，0.2.x 起
 * `MessageSourceMap` 不再有共享 `plugin` kind；0.1.x 的
 * `LlmRuntime.forAdapter` 也只在 `message.role === "assistant"` 时读
 * source，故同一形状跨 0.1.x / 0.2.x 均安全。
 */
export declare function runSparkle(llm: Pick<LlmRuntime, "stream">, provider: string, model: string, draft: string, signal: AbortSignal, options?: {
    system?: string;
    temperature?: number;
    maxTokens?: number;
}): Promise<string>;
/**
 * 读取当前 agent 会话的最近对话，拼成给建议生成器的上下文。
 * 兼容不同版本的 Session 读取面：优先 deriveMessages()，退回 messages 数组。
 * 只保留 user / assistant 文本轮次，最多取最后 4 条并限制总长度。
 */
export declare function extractSuggestContext(agent: Agent): string;
/**
 * 把模型输出整理成一句可直接填入输入框的建议：
 * 取第一行有效文本，去掉列表符、常见标签、包裹引号，合并空白并限制长度。
 */
export declare function normalizeSuggestion(raw: string): string;
/** 命令处理：解码草稿、风格与客户端选项 → 会话/极速路由 → 独立润色流 → 结果原路返回。 */
export declare function handleSparkleCommand(agent: Agent, rawInput: string, llm: Pick<LlmRuntime, "stream">, signal: AbortSignal, config?: Config): Promise<CommandResult>;
/**
 * `/sparkle-suggest` 命令处理：读取会话最近对话 → 选择极速/当前路由 →
 * 独立生成一句后续建议并整理为单行文本。不写入模型上下文（recordInput: false）。
 */
export declare function handleSuggestCommand(agent: Agent, llm: Pick<LlmRuntime, "stream">, signal: AbortSignal, config?: Config): Promise<CommandResult>;
export default class PromptSparkleService extends Service {
    config: Config;
    static inject: string[];
    static Config: z<Config>;
    constructor(ctx: Context, config?: Config);
}
