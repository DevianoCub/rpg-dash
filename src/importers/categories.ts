/**
 * Heuristic app/site classifier. It is deliberately small and transparent:
 * the goal is a useful "where did the time go" split, not perfect telemetry.
 */
export type AppCategory =
  | 'coding'
  | 'terminal'
  | 'browser'
  | 'communication'
  | 'social'
  | 'video'
  | 'games'
  | 'design'
  | 'office'
  | 'learning'
  | 'other';

export const APP_CATEGORIES: AppCategory[] = [
  'coding',
  'terminal',
  'browser',
  'communication',
  'social',
  'video',
  'games',
  'design',
  'office',
  'learning',
  'other',
];

const RULES: Array<{ category: AppCategory; patterns: RegExp }> = [
  {
    category: 'coding',
    patterns: /\b(code|code - oss|codium|vscode|cursor|intellij|webstorm|pycharm|goland|rider|clion|zed|neovim|vim|emacs|sublime|xcode|android studio|fleet)\b/i,
  },
  {
    category: 'terminal',
    patterns: /\b(terminal|konsole|alacritty|kitty|wezterm|iterm2|gnome-terminal|windows terminal|tmux|powershell|bash|zsh|fish)\b/i,
  },
  {
    category: 'communication',
    patterns: /\b(slack|discord|telegram|whatsapp|signal|teams|zoom|meet|element|matrix|thunderbird|mail|outlook|gmail)\b/i,
  },
  {
    category: 'social',
    patterns: /\b(twitter|x\.com|instagram|facebook|reddit|tiktok|mastodon|bluesky|threads|linkedin|vk\.com)\b/i,
  },
  {
    category: 'video',
    patterns: /\b(youtube|netflix|twitch|prime video|disney\+|hulu|vlc|mpv|plex|spotify|music)\b/i,
  },
  {
    category: 'games',
    patterns: /\b(steam|epic games|gog|minecraft|factorio|dota|league of legends|valorant|cs2|counter-strike|osu|chess)\b/i,
  },
  {
    category: 'design',
    patterns: /\b(figma|photoshop|illustrator|inkscape|gimp|krita|blender|affinity|canva|obsidian|notion)\b/i,
  },
  {
    category: 'office',
    patterns: /\b(word|excel|powerpoint|libreoffice|onlyoffice|google docs|google sheets|pages|numbers|keynote)\b/i,
  },
  {
    category: 'learning',
    patterns: /\b(anki|coursera|udemy|edx|khan academy|duolingo|brilliant|portswigger|hack the box|tryhackme|leetcode|exercism)\b/i,
  },
  {
    category: 'browser',
    patterns: /\b(firefox|chrome|chromium|brave|safari|edge|arc|vivaldi|opera)\b/i,
  },
];

export function categorizeApp(app: string, title = ''): AppCategory {
  const haystack = `${app} ${title}`.toLowerCase();
  for (const rule of RULES) {
    if (rule.patterns.test(haystack)) return rule.category;
  }
  return 'other';
}
