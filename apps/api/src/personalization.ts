import { prisma } from "./db.js";

export type UiPreferences = {
  workspaceName: string;
  avatar: string;
  accentColor: string;
  dashboardBackground: string;
  themePreset:
    | "system"
    | "soft-rose"
    | "midnight"
    | "ocean-calm"
    | "forest-focus"
    | "minimal-light"
    | "violet-studio";
  widgetStyle: "soft" | "glass" | "flat";
  layoutDensity: "comfortable" | "compact" | "cozy";
};

export const defaultUiPreferences: UiPreferences = {
  workspaceName: "Study Hub",
  avatar: "S",
  accentColor: "#3b82f6",
  dashboardBackground:
    "radial-gradient(circle at 0% 0%, rgba(219, 234, 254, 0.7), transparent 38%), radial-gradient(circle at 95% 10%, rgba(224, 242, 254, 0.7), transparent 34%)",
  themePreset: "system",
  widgetStyle: "soft",
  layoutDensity: "comfortable",
};

const legacyDefaultAccent = "#e11d77";
const legacyDefaultBackground =
  "radial-gradient(circle at 0% 0%, rgba(253, 220, 229, 0.7), transparent 38%), radial-gradient(circle at 95% 10%, rgba(252, 231, 243, 0.7), transparent 34%)";

export function normalizeThemePreset(value: string | undefined): UiPreferences["themePreset"] {
  if (value === "system" || value === "soft-rose" || value === "midnight" || value === "ocean-calm" || value === "forest-focus" || value === "minimal-light" || value === "violet-studio") {
    return value;
  }
  if (value === "pink") return "soft-rose";
  if (value === "dark") return "midnight";
  if (value === "minimal") return "minimal-light";
  if (value === "purple") return "violet-studio";
  return defaultUiPreferences.themePreset;
}

export async function ensurePersonalizationTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS user_ui_preferences (
      user_id VARCHAR(191) NOT NULL PRIMARY KEY,
      workspace_name VARCHAR(120) NOT NULL DEFAULT 'Study Hub',
      avatar VARCHAR(32) NOT NULL DEFAULT 'S',
      accent_color VARCHAR(16) NOT NULL DEFAULT '#3b82f6',
      dashboard_background TEXT NULL,
      theme_preset VARCHAR(32) NOT NULL DEFAULT 'system',
      widget_style VARCHAR(32) NOT NULL DEFAULT 'soft',
      layout_density VARCHAR(32) NOT NULL DEFAULT 'comfortable',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

export async function getUiPreferences(userId: string): Promise<UiPreferences> {
  const rows = await prisma.$queryRaw<
    Array<{
      workspace_name: string;
      avatar: string;
      accent_color: string;
      dashboard_background: string | null;
      theme_preset: string;
      widget_style: string;
      layout_density: string;
    }>
  >`
    SELECT workspace_name, avatar, accent_color, dashboard_background, theme_preset, widget_style, layout_density
    FROM user_ui_preferences
    WHERE user_id = ${userId}
    LIMIT 1
  `;

  const row = rows[0];
  if (!row) return defaultUiPreferences;
  const isLegacyDefault =
    row.accent_color?.trim().toLowerCase() === legacyDefaultAccent &&
    row.theme_preset === "soft-rose" &&
    row.dashboard_background === legacyDefaultBackground;
  return {
    workspaceName: row.workspace_name || defaultUiPreferences.workspaceName,
    avatar: sanitizeAvatar(row.avatar),
    accentColor: isLegacyDefault ? defaultUiPreferences.accentColor : row.accent_color || defaultUiPreferences.accentColor,
    dashboardBackground:
      isLegacyDefault ? defaultUiPreferences.dashboardBackground : row.dashboard_background || defaultUiPreferences.dashboardBackground,
    themePreset: isLegacyDefault ? defaultUiPreferences.themePreset : normalizeThemePreset(row.theme_preset),
    widgetStyle:
      row.widget_style === "glass" || row.widget_style === "flat"
        ? row.widget_style
        : "soft",
    layoutDensity:
      row.layout_density === "compact" || row.layout_density === "cozy"
        ? row.layout_density
        : "comfortable",
  };
}

export async function upsertUiPreferences(
  userId: string,
  prefs: Partial<UiPreferences>
) {
  const current = await getUiPreferences(userId);
  const next: UiPreferences = {
    ...current,
    ...Object.fromEntries(Object.entries(prefs).filter(([, value]) => value !== undefined)),
  };
  next.avatar = sanitizeAvatar(next.avatar);

  await prisma.$executeRaw`
    INSERT INTO user_ui_preferences (
      user_id, workspace_name, avatar, accent_color, dashboard_background, theme_preset, widget_style, layout_density
    )
    VALUES (
      ${userId},
      ${next.workspaceName},
      ${next.avatar},
      ${next.accentColor},
      ${next.dashboardBackground},
      ${next.themePreset},
      ${next.widgetStyle},
      ${next.layoutDensity}
    )
    ON CONFLICT (user_id) DO UPDATE SET
      workspace_name = EXCLUDED.workspace_name,
      avatar = EXCLUDED.avatar,
      accent_color = EXCLUDED.accent_color,
      dashboard_background = EXCLUDED.dashboard_background,
      theme_preset = EXCLUDED.theme_preset,
      widget_style = EXCLUDED.widget_style,
      layout_density = EXCLUDED.layout_density
  `;

  return getUiPreferences(userId);
}

function sanitizeAvatar(value: string) {
  return value.replace(/(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?)*)/gu, "").trim().slice(0, 8) || "S";
}
