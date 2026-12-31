import type { Lang } from "../engine/types";

export const en = {
  "app.name": "Real-Time Translator",
  "common.close": "Close",
  "common.tryAgain": "Try again",

  "name.label": "Your name",
  "name.done": "Done",
  "lang.label": "Your language",

  "invite.needName": "Enter your name to get a code.",
  "invite.body": "Have the other person scan this with their phone camera. It opens in Chinese.",
  "invite.qrLabel": "QR code to join this conversation",
  "invite.send": "Send link",
  "invite.copy": "Copy link",
  "invite.copied": "Copied",
  "invite.copyFailed": "Copy failed",
  "invite.shareTitle": "Join my conversation",
  "invite.shareText": "Join my conversation. 加入我的对话。",
  "invite.failed": "Couldn’t start a conversation. Check your internet connection.",

  "join.title": "{name} invited you to talk",
  "join.body": "Speak English. {name} hears you in Chinese, and you hear {name} in English.",
  "join.failed": "This invite link doesn’t work. Ask the other person to show you a new code.",
  "join.joinFailed": "Couldn’t join the conversation.",

  "check.start": "Check your sound and mic before you talk.",
  "sound.play": "Play a test sound",
  "sound.question": "Did you hear it? If not, check your volume and audio output.",
  "sound.yes": "Yes, I heard it",
  "sound.again": "Play again",
  "sound.unavailable": "This browser can’t play sound.",
  "mic.idle": "Now check your mic.",
  "mic.check": "Check mic",
  "mic.listening": "Now say something…",
  "mic.silent": "We didn’t hear anything. Check your mic, then try again.",
  "mic.missing": "Can’t use a microphone. Check that one is connected and not in use.",
  "mic.denied": "Your mic is blocked. Allow it in your browser’s site settings, then try again.",
  "mic.insecure": "The microphone only works over a secure (https) connection.",
  "mic.unsupported": "This browser can’t use a microphone.",

  "peer.hears": "Hears you in Chinese",
  "peer.left": "{name} left the conversation.",
  "conv.end": "End",
  "conv.endLabel": "End conversation",
  "conv.new": "New conversation",

  "talk.label": "Hold to talk",
  "talk.hint": "Press and hold while you speak, then let go.",
  "status.name": "Enter your name to start.",
  "status.joining": "Joining…",
  "status.connecting": "Connecting to the translation server…",
  "status.waiting": "Waiting for the other person…",
  "status.hold": "Hold to talk",
  "status.talking": "Listening… let go when you’re done.",
  "status.partnerTalking": "{name} is talking…",
  "status.playing": "Playing the translation…",

  "resume.body": "Your browser needs a tap before it can play sound again.",
  "resume.button": "Turn the sound back on",

  "error.micDenied.title": "Microphone blocked",
  "error.micDenied.body": "Allow the microphone for this site in your browser settings, then try again.",
  "error.micLost.title": "Can’t hear your microphone",
  "error.micLost.body": "Check that your microphone is connected, then try again.",
  "error.network.title": "Connection lost",
  "error.network.body": "Trying to reconnect. Translation resumes when you’re back online.",
  "error.unknown.title": "Something went wrong",
  "error.unknown.body": "Try again. If it keeps happening, reload the page.",

  "debug.title": "Debug",
  "debug.log": "Event log",
  "debug.logCount": "{count} events, newest first",
} as const;

export type StringKey = keyof typeof en;
export type Vars = Readonly<Record<string, string | number>>;

export const zh: Record<StringKey, string> = {
  "app.name": "实时翻译",
  "common.close": "关闭",
  "common.tryAgain": "重试",

  "name.label": "你的名字",
  "name.done": "完成",
  "lang.label": "你的语言",

  "invite.needName": "输入你的名字，即可生成二维码。",
  "invite.body": "请对方用手机相机扫描，打开后是英文界面。",
  "invite.qrLabel": "加入此对话的二维码",
  "invite.send": "发送链接",
  "invite.copy": "复制链接",
  "invite.copied": "已复制",
  "invite.copyFailed": "复制失败",
  "invite.shareTitle": "加入我的对话",
  "invite.shareText": "Join my conversation. 加入我的对话。",
  "invite.failed": "无法开始对话。请检查网络连接。",

  "join.title": "{name} 邀请你对话",
  "join.body": "请说中文，{name} 会听到英语翻译；你会听到 {name} 的中文翻译。",
  "join.failed": "这个邀请链接无效。请让对方给你看新的二维码。",
  "join.joinFailed": "无法加入对话。",

  "check.start": "说话前，请先检查声音和麦克风。",
  "sound.play": "播放测试音",
  "sound.question": "听到了吗？如果没有，请检查音量和音频输出。",
  "sound.yes": "听到了",
  "sound.again": "再放一次",
  "sound.unavailable": "此浏览器无法播放声音。",
  "mic.idle": "现在检查麦克风。",
  "mic.check": "检查麦克风",
  "mic.listening": "现在请说句话…",
  "mic.silent": "没有听到声音。请检查麦克风，然后重试。",
  "mic.missing": "无法使用麦克风。请检查它是否已连接，且没有被其他应用占用。",
  "mic.denied": "麦克风被阻止。请在浏览器的网站设置中允许，然后重试。",
  "mic.insecure": "麦克风只能在安全的 (https) 连接下使用。",
  "mic.unsupported": "此浏览器无法使用麦克风。",

  "peer.hears": "会听到你的英语翻译",
  "peer.left": "{name} 已离开对话。",
  "conv.end": "结束",
  "conv.endLabel": "结束对话",
  "conv.new": "开始新对话",

  "talk.label": "按住说话",
  "talk.hint": "说话时按住按钮，说完松开。",
  "status.name": "请先输入你的名字。",
  "status.joining": "正在加入…",
  "status.connecting": "正在连接翻译服务器…",
  "status.waiting": "正在等待对方加入…",
  "status.hold": "按住说话",
  "status.talking": "正在听… 说完就松开。",
  "status.partnerTalking": "{name} 正在说话…",
  "status.playing": "正在播放翻译…",

  "resume.body": "浏览器需要你轻触一下，才能再次播放声音。",
  "resume.button": "恢复声音",

  "error.micDenied.title": "麦克风被阻止",
  "error.micDenied.body": "请在浏览器设置中允许此网站使用麦克风，然后重试。",
  "error.micLost.title": "听不到你的麦克风",
  "error.micLost.body": "请检查麦克风是否已连接，然后重试。",
  "error.network.title": "网络连接中断",
  "error.network.body": "正在重新连接。恢复联网后会继续翻译。",
  "error.unknown.title": "出了点问题",
  "error.unknown.body": "请重试。如果一直出现，请刷新页面。",

  "debug.title": "调试",
  "debug.log": "事件日志",
  "debug.logCount": "{count} 个事件，最新的在前",
};

const tables: Record<Lang, Readonly<Record<StringKey, string>>> = { en, zh };

export function t(key: StringKey, vars: Vars | undefined, lang: Lang): string {
  const template = tables[lang][key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match: string, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}
