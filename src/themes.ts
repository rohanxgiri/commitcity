export type ThemeName = "graphite" | "terminal" | "paper";

export type Theme = {
  name: ThemeName; label: string;
  bg: string; border: string; title: string; text: string; muted: string; grid: string;
  building: string; shade: string; outline: string; window: string; lit: string; accent: string; park: string;
  /** Font stacks start with the bundled font used for GIFs, then close system matches for SVGs. */
  font: string; titleFont: string; titleWeight: number;
  /** Bundled font files, in the order they are handed to the rasterizer. */
  files: string[]; family: string;
};

const INTER = "Inter, 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'DejaVu Sans Mono', monospace";
const SERIF = "Gelasio, Georgia, 'Times New Roman', serif";

export const themes: Record<ThemeName, Theme> = {
  graphite: {
    name: "graphite", label: "Graphite",
    bg: "#141619", border: "#35383e", title: "#eeeff0", text: "#b9bec5", muted: "#8d949e", grid: "#2d3137",
    building: "#1e2227", shade: "#191c20", outline: "#a4abb4", window: "#46505a", lit: "#f0aa78", accent: "#6d7681", park: "#809581",
    font: INTER, titleFont: INTER, titleWeight: 600, files: ["Inter-400.ttf", "Inter-600.ttf"], family: "Inter",
  },
  terminal: {
    name: "terminal", label: "Terminal",
    bg: "#0f150f", border: "#385038", title: "#d7ebc9", text: "#a9c99e", muted: "#80a077", grid: "#2b3a2c",
    building: "#141f15", shade: "#141f15", outline: "#89b77d", window: "#739a68", lit: "#d1e9aa", accent: "#89b77d", park: "#8bad77",
    font: MONO, titleFont: MONO, titleWeight: 700, files: ["JetBrainsMono-400.ttf", "JetBrainsMono-700.ttf"], family: "JetBrains Mono",
  },
  paper: {
    name: "paper", label: "Paper",
    bg: "#f4f0e8", border: "#d2cbbf", title: "#242826", text: "#4b4a45", muted: "#6b695f", grid: "#dcd5c8",
    building: "#fbf8f1", shade: "#b9b2a4", outline: "#4a4842", window: "#6f6c63", lit: "#a95136", accent: "#a95136", park: "#66735a",
    font: SERIF, titleFont: SERIF, titleWeight: 600, files: ["Gelasio-400.ttf", "Gelasio-600.ttf"], family: "Gelasio",
  },
};
