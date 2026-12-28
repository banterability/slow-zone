import type { PositionResponse, TrainResponse } from "../types/responses.js";

export function parseTrain(attributes: TrainResponse, position?: PositionResponse) {
  return {
    destination: parseDestination(attributes),
    location: parseLocation(attributes, position),
    prediction: parsePrediction(attributes),
    route: parseRoute(attributes),
    station: parseStation(attributes),
    status: parseStatus(attributes),
  };
}

export function parseStatus({ isApp, isDly, isFlt, isSch }: TrainResponse) {
  return {
    approaching: asBoolean(isApp),
    delayed: asBoolean(isDly),
    faulty: asBoolean(isFlt),
    scheduled: asBoolean(isSch),
  };
}

export function parseStation({ staId, stpId, staNm, stpDe }: TrainResponse) {
  return {
    id: asInteger(staId),
    name: staNm,
    stop: {
      id: asInteger(stpId),
      description: stpDe,
    },
  };
}

export function parseLocation({ lat, lon, heading }: TrainResponse, position?: PositionResponse) {
  // ttfollow.aspx reports the train's position once, at ctatt.position,
  // instead of on each stop row. Every row is the same train at the same
  // instant, so the position stands in for a row's missing coordinates.
  const coordinates = lat && lon && heading ? { lat, lon, heading } : position;

  if (coordinates?.lat && coordinates.lon && coordinates.heading) {
    return {
      latitude: asFloat(coordinates.lat),
      longitude: asFloat(coordinates.lon),
      heading: asInteger(coordinates.heading),
    };
  } else {
    return;
  }
}

const ABBREVIATED_ROUTE_NAMES = {
  Brn: "Brown",
  G: "Green",
  Org: "Orange",
  P: "Purple",
  Y: "Yellow",
};

export function parseRoute({ rn, rt, trDr }: TrainResponse) {
  const routeName = ABBREVIATED_ROUTE_NAMES[rt as keyof typeof ABBREVIATED_ROUTE_NAMES] || rt;

  return {
    class: routeName.toLowerCase(),
    directionId: asInteger(trDr),
    id: rt,
    name: routeName,
    run: rn,
  };
}

export function parsePrediction({ arrT, prdt }: TrainResponse) {
  const arrivalTime = asDate(arrT);
  const predictionTime = asDate(prdt);
  const diffMs = arrivalTime.getTime() - predictionTime.getTime();

  const predictionAge = Math.round(diffMs / 1000);
  const arrivalMinutes = Math.round(diffMs / 60000);
  const arrivalString = formatTime(arrivalTime);

  return {
    arrivalMinutes: arrivalMinutes,
    arrivalString: arrivalString,
    arrivalTime: arrivalTime,
    predictionAge: predictionAge,
    predictionTime: predictionTime,
  };
}

export function parseDestination({ destSt, destNm }: TrainResponse) {
  return {
    id: asInteger(destSt),
    name: destNm,
  };
}

export function asBoolean(booleanString: string): boolean {
  return asInteger(booleanString) === 1;
}

// The CTA reports Chicago wall-clock times without a zone. This is the zone
// those timestamps belong to, regardless of where the code is running.
const TIME_ZONE = "America/Chicago";
const DAY_IN_MS = 24 * 60 * 60 * 1000;

type WallClock = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

const chicagoClock = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function wallClockAt(instantMs: number): WallClock {
  const parts: Record<string, number> = {};

  for (const part of chicagoClock.formatToParts(instantMs)) {
    if (part.type !== "literal") parts[part.type] = parseInt(part.value, 10);
  }

  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

function wallClockAsUtcMs({ year, month, day, hour, minute, second }: WallClock): number {
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

function chicagoOffsetAt(instantMs: number): number {
  return wallClockAsUtcMs(wallClockAt(instantMs)) - instantMs;
}

function isSameWallClock(a: WallClock, b: WallClock): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute &&
    a.second === b.second
  );
}

function instantAtChicagoWallClock(target: WallClock): Date {
  const guess = wallClockAsUtcMs(target);
  const earlier = guess - chicagoOffsetAt(guess - DAY_IN_MS);
  const later = guess - chicagoOffsetAt(guess + DAY_IN_MS);

  // When the clocks go back an hour repeats; pick its first (daylight) occurrence.
  if (isSameWallClock(wallClockAt(earlier), target)) return new Date(earlier);
  if (isSameWallClock(wallClockAt(later), target)) return new Date(later);

  // When the clocks spring forward an hour is skipped; move past the gap, as
  // Chicago's own local Date does.
  return new Date(earlier);
}

export function asDate(timeString: string): Date {
  const matches = timeString.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);

  if (!matches) throw new Error("Not a date string");

  const [year, month, day, hour, minute, second] = matches
    .slice(1)
    .map((value) => parseInt(value, 10));

  return instantAtChicagoWallClock({ year, month, day, hour, minute, second });
}

export function formatTime(date: Date): string {
  const { hour, minute } = wallClockAt(date.getTime());

  if (hour === 0 && minute === 0) return "midnight";
  if (hour === 12 && minute === 0) return "noon";

  const period = hour < 12 ? "a.m." : "p.m.";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;

  if (minute === 0) return `${displayHour} ${period}`;

  return `${displayHour}:${minute.toString().padStart(2, "0")} ${period}`;
}

export function asFloat(floatString: string): number {
  return parseFloat(floatString);
}

export function asInteger(integerString: string): number {
  return parseInt(integerString, 10);
}
