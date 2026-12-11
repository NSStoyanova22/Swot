import type { DailyTarget, Settings, User } from "@prisma/client";

export type PublicUserDto = {
  id: string;
  name: string;
  createdAt: string;
};

export function toPublicUser(user: Pick<User, "id" | "name" | "createdAt">): PublicUserDto {
  return {
    id: user.id,
    name: user.name,
    createdAt: user.createdAt.toISOString(),
  };
}

export function toPublicSettings(settings: Settings | null, extras: Record<string, unknown> = {}) {
  if (!settings) return null;
  return {
    id: settings.id,
    userId: settings.userId,
    cutoffTime: settings.cutoffTime,
    soundsEnabled: settings.soundsEnabled,
    shortSessionMinutes: settings.shortSessionMinutes,
    longSessionMinutes: settings.longSessionMinutes,
    breakSessionMinutes: settings.breakSessionMinutes,
    createdAt: settings.createdAt.toISOString(),
    ...extras,
  };
}

export function toPublicTarget(target: Pick<DailyTarget, "id" | "userId" | "weekday" | "targetMinutes" | "createdAt">) {
  return {
    id: target.id,
    userId: target.userId,
    weekday: target.weekday,
    targetMinutes: target.targetMinutes,
    createdAt: target.createdAt.toISOString(),
  };
}

