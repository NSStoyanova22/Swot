import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import cookie from "@fastify/cookie";
import "dotenv/config";
import { ensureAchievementsTable, recomputeAndStoreAchievements } from "./achievements.js";
import { getAnalyticsPrediction } from "./analytics-prediction.js";
import { prisma } from "./db.js";
import { ensureDistractionTables, getDistractionAnalytics } from "./distractions.js";
import {
  getCelebrationSettings,
  setCelebrationSettings,
  ensureGradesTables,
  getGradeRiskSettings,
  getIgnoredShkoloSubjects,
  setGradeRiskSettings,
  setIgnoredShkoloSubjects,
  type CelebrationSettings,
  type GradeRiskSettings,
} from "./grades.js";
import { getAnalyticsInsights } from "./insights.js";
import { buildCalendarFeed, createCalendarFeedToken, hashCalendarFeedToken } from "./calendar-feed.js";
import { ensurePlannerTables } from "./planner.js";
import { ensureStudyOrganizationTables } from "./organization.js";
import { ensurePersonalizationTable, getUiPreferences, normalizeThemePreset, upsertUiPreferences } from "./personalization.js";
import { ensureProductivityTables, getProductivityOverview, recomputeAndStoreProductivity } from "./productivity.js";
import { generateStudyReportPdf } from "./reports.js";
import { routes } from "./routes.js";
import { authRoutes } from "./auth.js";
import { getCurrentUserId, registerAuthenticationGuard } from "./request-identity.js";
import { ensureStreakTables, getStreakOverview, recomputeAndStoreStreak } from "./streak.js";
import { ensureAdaptiveTimerTables, getAdaptiveEnabled, getTimerRecommendation, setAdaptiveEnabled } from "./timer-adaptive.js";
import { ensureLegacyImportTable, getLegacyImportStatus, importLegacyData, LEGACY_USER_ID } from "./legacy-import.js";
import { toPublicSettings, toPublicTarget, toPublicUser } from "./user-dto.js";

const app = Fastify({
  logger: {
    serializers: {
      req(request) {
        let url = request.url;
        if (url?.startsWith("/calendar.ics")) {
          const parsed = new URL(url, "http://localhost");
          if (parsed.searchParams.has("token")) parsed.searchParams.set("token", "[redacted]");
          url = `${parsed.pathname}${parsed.search}`;
        }
        return {
          method: request.method,
          url,
          hostname: request.hostname,
          remoteAddress: request.raw.socket.remoteAddress ?? "",
          remotePort: request.raw.socket.remotePort ?? 0,
        };
      },
    },
  },
});

const requestStartedAt = new WeakMap<object, bigint>();
app.addHook("onRequest", async (request) => {
  requestStartedAt.set(request, process.hrtime.bigint());
});
app.addHook("onSend", async (request, reply) => {
  const startedAt = requestStartedAt.get(request);
  if (startedAt === undefined) return;
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
  reply.header("Server-Timing", `app;dur=${durationMs.toFixed(1)}`);
  if (durationMs >= 500) {
    request.log.warn({ durationMs: Math.round(durationMs), route: request.routeOptions.url }, "Slow API request");
  }
});

const corsOrigins = process.env.CORS_ORIGIN?.split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const corsOriginOption =
  corsOrigins && corsOrigins.length === 1
    ? corsOrigins[0]
    : corsOrigins && corsOrigins.length > 1
      ? corsOrigins
      : true;

await app.register(cors, {
  origin: corsOriginOption as never,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
});
await app.register(cookie);
registerAuthenticationGuard(app);
await app.register(multipart, {
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1,
  },
});
await ensureAchievementsTable();
await ensureStreakTables();
await ensureProductivityTables();
await ensureDistractionTables();
await ensurePlannerTables();
await ensureStudyOrganizationTables();
await ensurePersonalizationTable();
await ensureAdaptiveTimerTables();
await ensureGradesTables();
await ensureLegacyImportTable();

app.get("/health", async () => ({ ok: true, name: "Swot API" }));
await app.register(authRoutes, { allowedOrigins: corsOrigins, secureCookies: process.env.NODE_ENV === "production" });

app.get("/me", async () => {
  const me = await prisma.user.findUnique({
    where: { id: getCurrentUserId() },
    select: { id: true, name: true, createdAt: true, settings: true, targets: true },
  });
  if (!me) return me;

  const [adaptiveEnabled, uiPreferences, ignoredShkoloSubjects, riskSettings, celebrationSettings] = await Promise.all([
    getAdaptiveEnabled(getCurrentUserId()),
    getUiPreferences(getCurrentUserId()),
    getIgnoredShkoloSubjects(getCurrentUserId()),
    getGradeRiskSettings(getCurrentUserId()),
    getCelebrationSettings(getCurrentUserId()),
  ]);
  return {
    ...toPublicUser(me),
    settings: toPublicSettings(me.settings, { adaptiveEnabled, ...riskSettings, ...celebrationSettings }),
    targets: me.targets.map(toPublicTarget),
    uiPreferences,
    ignoredShkoloSubjects,
  };
});

app.get("/legacy-import/status", async () => getLegacyImportStatus(getCurrentUserId()));

app.post("/legacy-import", async (_req, reply) => {
  try {
    const result = await importLegacyData(LEGACY_USER_ID, getCurrentUserId());
    return reply.code(201).send(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Legacy import failed.";
    const statusCode = message.includes("already") || message.includes("already contains") ? 409 : 400;
    return reply.code(statusCode).send({ error: message });
  }
});

app.get("/achievements", async () => {
  return recomputeAndStoreAchievements(getCurrentUserId());
});

app.get("/streak", async () => {
  return getStreakOverview(getCurrentUserId());
});

app.get("/productivity", async () => {
  return getProductivityOverview(getCurrentUserId());
});

app.get("/timer/recommendation", async () => {
  return getTimerRecommendation(getCurrentUserId());
});

app.get("/distractions/analytics", async (req) => {
  const query = req.query as { days?: string };
  const days = query.days ? Number(query.days) : 30;
  return getDistractionAnalytics(getCurrentUserId(), days);
});

app.get("/analytics/insights", async () => {
  return getAnalyticsInsights(getCurrentUserId());
});

app.get("/analytics/prediction", async () => {
  return getAnalyticsPrediction(getCurrentUserId());
});

app.get("/reports/study.pdf", async (_req, reply) => {
  const bytes = await generateStudyReportPdf(getCurrentUserId());
  reply
    .header("Content-Type", "application/pdf")
    .header("Content-Disposition", 'attachment; filename="swot-study-report.pdf"')
    .send(Buffer.from(bytes));
});

app.get("/me/calendar-feed", async () => {
  const saved = await prisma.calendarFeedToken.findUnique({
    where: { userId: getCurrentUserId() },
    select: { id: true },
  });
  return { configured: Boolean(saved) };
});

app.post("/me/calendar-feed", async (_req, reply) => {
  const userId = getCurrentUserId();
  const token = createCalendarFeedToken();
  await prisma.calendarFeedToken.upsert({
    where: { userId },
    create: { userId, tokenHash: hashCalendarFeedToken(token) },
    update: { tokenHash: hashCalendarFeedToken(token) },
  });
  return reply.code(201).send({ token });
});

app.get("/calendar.ics", async (req, reply) => {
  const { token } = req.query as { token?: string };
  if (!token || token.length < 40 || token.length > 128) {
    return reply.code(401).send({ error: "A valid calendar feed token is required." });
  }

  const feedOwner = await prisma.calendarFeedToken.findUnique({
    where: { tokenHash: hashCalendarFeedToken(token) },
    select: { userId: true },
  });
  if (!feedOwner) {
    return reply.code(401).send({ error: "A valid calendar feed token is required." });
  }

  const userId = feedOwner.userId;
  const [sessions, plannedBlocks] = await Promise.all([
    prisma.$queryRaw<Array<{
      id: string;
      start_time: Date;
      end_time: Date;
      note: string | null;
      course_name: string | null;
      activity_name: string | null;
    }>>`
      SELECT s.id, s."startTime" AS start_time, s."endTime" AS end_time, s.note,
             c.name AS course_name, a.name AS activity_name
      FROM "StudySession" s
      LEFT JOIN "Course" c ON c.id = s."courseId" AND c."userId" = s."userId"
      LEFT JOIN "Activity" a ON a.id = s."activityId" AND a."userId" = s."userId" AND a."courseId" = s."courseId"
      WHERE s."userId" = ${userId}
      ORDER BY s."startTime" ASC
    `,
    prisma.$queryRaw<Array<{
      id: bigint;
      start_time: Date;
      end_time: Date;
      note: string | null;
      course_name: string | null;
      activity_name: string | null;
    }>>`
      SELECT b.id, b.start_time, b.end_time, b.note,
             c.name AS course_name, a.name AS activity_name
      FROM planned_study_blocks b
      LEFT JOIN "Course" c ON c.id = b.course_id AND c."userId" = b.user_id
      LEFT JOIN "Activity" a ON a.id = b.activity_id AND a."userId" = b.user_id AND a."courseId" = b.course_id
      WHERE b.user_id = ${userId}
      ORDER BY b.start_time ASC
    `,
  ]);

  const events = [
    ...sessions.map((session) => ({
      uid: `session-${session.id}@swot.calendar`,
      startTime: session.start_time,
      endTime: session.end_time,
      summary: `Study: ${session.course_name ?? "Course"}${session.activity_name ? ` - ${session.activity_name}` : ""}`,
      description: session.note,
      status: "CONFIRMED" as const,
    })),
    ...plannedBlocks.map((block) => ({
      uid: `planned-${block.id.toString()}@swot.calendar`,
      startTime: block.start_time,
      endTime: block.end_time,
      summary: `Planned: ${block.course_name ?? "Study block"}${block.activity_name ? ` - ${block.activity_name}` : ""}`,
      description: block.note,
      status: "TENTATIVE" as const,
    })),
  ].sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

  return reply
    .header("Content-Type", "text/calendar; charset=utf-8")
    .header("Content-Disposition", 'inline; filename="swot-calendar.ics"')
    .header("Cache-Control", "no-store")
    .send(buildCalendarFeed(events));
});

app.put("/me/preferences", async (req, reply) => {
  const body = req.body as {
    settings?: {
      cutoffTime?: string;
      soundsEnabled?: boolean;
      shortSessionMinutes?: number;
      longSessionMinutes?: number;
      breakSessionMinutes?: number;
      adaptiveEnabled?: boolean;
      riskEnabled?: boolean;
      riskThresholdMode?: "score" | "grade";
      riskScoreThreshold?: number;
      riskGradeThresholdByScale?: {
        bulgarian?: number;
        german?: number;
        percentage?: number;
      };
      riskLookback?: "currentTerm" | "previousTerm" | "academicYear";
      riskMinDataPoints?: number;
      riskUseTermFinalIfAvailable?: boolean;
      riskShowOnlyIfBelowThreshold?: boolean;
      celebrationEnabled?: boolean;
      celebrationScoreThreshold?: number;
      celebrationCooldownHours?: number;
      celebrationShowFor?: "gradeItem" | "termFinal" | "courseAverage" | "all";
    };
    targets?: Array<{ weekday: number; targetMinutes: number }>;
    uiPreferences?: {
      workspaceName?: string;
      avatar?: string;
      accentColor?: string;
      dashboardBackground?: string;
      themePreset?:
        | "system"
        | "soft-rose"
        | "midnight"
        | "ocean-calm"
        | "forest-focus"
        | "minimal-light"
        | "violet-studio"
        | "pink"
        | "purple"
        | "dark"
        | "minimal";
      widgetStyle?: "soft" | "glass" | "flat";
      layoutDensity?: "comfortable" | "compact" | "cozy";
    };
    ignoredShkoloSubjects?: string[];
  };

  if (!body.settings || !body.targets) {
    return reply.code(400).send({ error: "Missing settings or targets payload." });
  }

  const { settings, targets } = body;
  const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

  if (!settings.cutoffTime || !timePattern.test(settings.cutoffTime)) {
    return reply.code(400).send({ error: "Invalid cutoffTime. Use HH:MM format." });
  }

  const cutoffTime = settings.cutoffTime;
  const soundsEnabled = settings.soundsEnabled ?? true;
  const shortSessionMinutes = Number(settings.shortSessionMinutes);
  const longSessionMinutes = Number(settings.longSessionMinutes);
  const breakSessionMinutes = Number(settings.breakSessionMinutes);
  const adaptiveEnabled = settings.adaptiveEnabled ?? true;
  const riskSettingsInput: Partial<GradeRiskSettings> = {};
  if (settings.riskEnabled !== undefined) riskSettingsInput.riskEnabled = settings.riskEnabled;
  if (settings.riskThresholdMode !== undefined) riskSettingsInput.riskThresholdMode = settings.riskThresholdMode;
  if (settings.riskScoreThreshold !== undefined) riskSettingsInput.riskScoreThreshold = settings.riskScoreThreshold;
  if (settings.riskGradeThresholdByScale !== undefined) {
    riskSettingsInput.riskGradeThresholdByScale = {
      bulgarian: settings.riskGradeThresholdByScale.bulgarian ?? 4.5,
      german: settings.riskGradeThresholdByScale.german ?? 3.5,
      percentage: settings.riskGradeThresholdByScale.percentage ?? 70,
    };
  }
  if (settings.riskLookback !== undefined) riskSettingsInput.riskLookback = settings.riskLookback;
  if (settings.riskMinDataPoints !== undefined) riskSettingsInput.riskMinDataPoints = settings.riskMinDataPoints;
  if (settings.riskUseTermFinalIfAvailable !== undefined) {
    riskSettingsInput.riskUseTermFinalIfAvailable = settings.riskUseTermFinalIfAvailable;
  }
  if (settings.riskShowOnlyIfBelowThreshold !== undefined) {
    riskSettingsInput.riskShowOnlyIfBelowThreshold = settings.riskShowOnlyIfBelowThreshold;
  }
  const celebrationSettingsInput: Partial<CelebrationSettings> = {};
  if (settings.celebrationEnabled !== undefined) {
    celebrationSettingsInput.celebrationEnabled = settings.celebrationEnabled;
  }
  if (settings.celebrationScoreThreshold !== undefined) {
    celebrationSettingsInput.celebrationScoreThreshold = settings.celebrationScoreThreshold;
  }
  if (settings.celebrationCooldownHours !== undefined) {
    celebrationSettingsInput.celebrationCooldownHours = settings.celebrationCooldownHours;
  }
  if (settings.celebrationShowFor !== undefined) {
    celebrationSettingsInput.celebrationShowFor = settings.celebrationShowFor;
  }

  if (typeof adaptiveEnabled !== "boolean") {
    return reply.code(400).send({ error: "adaptiveEnabled must be a boolean." });
  }

  const durationValues = [shortSessionMinutes, longSessionMinutes, breakSessionMinutes];
  const hasInvalidDuration = durationValues.some(
    (value) => typeof value !== "number" || !Number.isFinite(value) || value <= 0
  );
  if (hasInvalidDuration) {
    return reply.code(400).send({ error: "Session duration values must be positive numbers." });
  }

  if (!Array.isArray(targets) || targets.length !== 7) {
    return reply.code(400).send({ error: "Provide exactly seven daily targets (Mon-Sun)." });
  }

  const weekdays = new Set(targets.map((target) => target.weekday));
  const isInvalidWeekday = Array.from(weekdays).some(
    (weekday) => !Number.isInteger(weekday) || weekday < 1 || weekday > 7
  );
  const hasInvalidTargetValue = targets.some(
    (target) =>
      typeof target.targetMinutes !== "number" ||
      !Number.isFinite(target.targetMinutes) ||
      target.targetMinutes < 0
  );

  if (weekdays.size !== 7 || isInvalidWeekday || hasInvalidTargetValue) {
    return reply
      .code(400)
      .send({ error: "Targets must include weekdays 1-7 with non-negative minutes." });
  }

  if (
    body.ignoredShkoloSubjects !== undefined &&
    (!Array.isArray(body.ignoredShkoloSubjects) ||
      body.ignoredShkoloSubjects.some((item) => typeof item !== "string"))
  ) {
    return reply
      .code(400)
      .send({ error: "ignoredShkoloSubjects must be an array of strings." });
  }

  await prisma.$transaction(async (tx) => {
    await tx.settings.upsert({
      where: { userId: getCurrentUserId() },
      update: {
        cutoffTime,
        soundsEnabled,
        shortSessionMinutes: Math.round(shortSessionMinutes),
        longSessionMinutes: Math.round(longSessionMinutes),
        breakSessionMinutes: Math.round(breakSessionMinutes),
      },
      create: {
        userId: getCurrentUserId(),
        cutoffTime,
        soundsEnabled,
        shortSessionMinutes: Math.round(shortSessionMinutes),
        longSessionMinutes: Math.round(longSessionMinutes),
        breakSessionMinutes: Math.round(breakSessionMinutes),
      },
    });

    for (const target of targets) {
      await tx.dailyTarget.upsert({
        where: { userId_weekday: { userId: getCurrentUserId(), weekday: target.weekday } },
        update: { targetMinutes: Math.round(target.targetMinutes) },
        create: {
          userId: getCurrentUserId(),
          weekday: target.weekday,
          targetMinutes: Math.round(target.targetMinutes),
        },
      });
    }
  });

  await setAdaptiveEnabled(getCurrentUserId(), adaptiveEnabled);
  const nextUiPreferences = body.uiPreferences
    ? {
        ...body.uiPreferences,
        themePreset: body.uiPreferences.themePreset
          ? normalizeThemePreset(body.uiPreferences.themePreset)
          : undefined,
      }
    : {};
  const uiPreferences = await upsertUiPreferences(getCurrentUserId(), nextUiPreferences);
  const ignoredShkoloSubjects =
    body.ignoredShkoloSubjects !== undefined
      ? await setIgnoredShkoloSubjects(getCurrentUserId(), body.ignoredShkoloSubjects)
      : await getIgnoredShkoloSubjects(getCurrentUserId());
  const riskSettings = await setGradeRiskSettings(getCurrentUserId(), riskSettingsInput);
  const celebrationSettings = await setCelebrationSettings(
    getCurrentUserId(),
    celebrationSettingsInput,
  );

  await recomputeAndStoreAchievements(getCurrentUserId());
  await recomputeAndStoreStreak(getCurrentUserId());
  await recomputeAndStoreProductivity(getCurrentUserId());
  const me = await prisma.user.findUnique({
    where: { id: getCurrentUserId() },
    select: { id: true, name: true, createdAt: true, settings: true, targets: true },
  });
  if (!me) return me;
  return {
    ...toPublicUser(me),
    settings: toPublicSettings(me.settings, { adaptiveEnabled, ...riskSettings, ...celebrationSettings }),
    targets: me.targets.map(toPublicTarget),
    uiPreferences,
    ignoredShkoloSubjects,
  };
});

await app.register(routes);

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? "0.0.0.0";
export { app };
if (process.env.NODE_ENV !== "test") {
  app.listen({ port, host }).catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
}
