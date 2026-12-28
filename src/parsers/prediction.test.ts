import { describe, beforeAll, afterAll, test, expect, vi } from "vitest";

import type { BooleanNumber, RouteId, TrainDirection } from "../types/responses.js";
import { asDate, formatTime, parsePrediction } from "./train.js";

const MOCK_ATTRIBUTES = {
  staId: "40160",
  stpId: "30031",
  staNm: "LaSalle/Van Buren",
  stpDe: "Service at Inner Loop platform",
  rn: "715",
  rt: "Org" as RouteId,
  destSt: "30182",
  destNm: "Midway",
  trDr: "5" as TrainDirection,
  prdt: "2014-10-07T14:49:27",
  arrT: "2014-10-07T14:50:27",
  isApp: "1" as BooleanNumber,
  isSch: "0" as BooleanNumber,
  isDly: "0" as BooleanNumber,
  isFlt: "0" as BooleanNumber,
  flags: "",
  lat: "41.87685",
  lon: "-87.6327",
  heading: "269",
};

describe("Prediction", () => {
  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2014, 9, 7, 14, 50, 57));
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  describe("arrivalTime", () => {
    test("returns a Date", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2014-10-07T14:50:27",
      });

      expect(prediction.arrivalTime).toStrictEqual(new Date("2014-10-07T19:50:27.000Z"));
    });

    test("interprets summer timestamps as Chicago daylight time", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2026-09-10T17:14:02",
      });

      expect(prediction.arrivalTime.toISOString()).toBe("2026-09-10T22:14:02.000Z");
    });

    test("interprets winter timestamps as Chicago standard time", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2026-01-15T08:00:00",
      });

      expect(prediction.arrivalTime.toISOString()).toBe("2026-01-15T14:00:00.000Z");
    });
  });

  describe("predictionTime", () => {
    test("returns a Date", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        prdt: "2014-10-07T14:49:27",
      });

      expect(prediction.predictionTime).toStrictEqual(new Date("2014-10-07T19:49:27.000Z"));
    });

    test("returns the right instant for a UTC-hosted process", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        prdt: "2026-09-10T17:14:02",
      });

      expect(prediction.predictionTime.toISOString()).toBe("2026-09-10T22:14:02.000Z");
    });
  });

  describe("arrivalMinutes", () => {
    test("converts time difference to minutes", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2014-02-01T12:05:00",
        prdt: "2014-02-01T12:00:00",
      });

      expect(prediction.arrivalMinutes).toBe(5);
    });

    test("rounds down at < 30 seconds", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2014-02-01T12:01:29",
        prdt: "2014-02-01T12:00:00",
      });

      expect(prediction.arrivalMinutes).toBe(1);
    });

    test("rounds up at > 30 seconds", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2014-02-01T12:01:31",
        prdt: "2014-02-01T12:00:00",
      });

      expect(prediction.arrivalMinutes).toBe(2);
    });
  });

  describe("arrivalString", () => {
    test("formats as DateTime.TIME_SIMPLE", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2022-12-06T16:36:05",
      });
      expect(prediction.arrivalString).toBe("4:36 p.m.");
    });

    test("formats morning times in Chicago", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2026-07-01T09:05:00",
      });

      expect(prediction.arrivalString).toBe("9:05 a.m.");
    });

    test("uses daylight time on the day before the clocks go back", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2026-10-31T12:30:00",
      });

      expect(prediction.arrivalTime.toISOString()).toBe("2026-10-31T17:30:00.000Z");
      expect(prediction.arrivalString).toBe("12:30 p.m.");
    });

    test("uses standard time on the day after the clocks go back", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2026-11-02T12:30:00",
      });

      expect(prediction.arrivalTime.toISOString()).toBe("2026-11-02T18:30:00.000Z");
      expect(prediction.arrivalString).toBe("12:30 p.m.");
    });

    test("uses standard time on the day before the clocks spring forward", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2026-03-07T12:30:00",
      });

      expect(prediction.arrivalTime.toISOString()).toBe("2026-03-07T18:30:00.000Z");
      expect(prediction.arrivalString).toBe("12:30 p.m.");
    });

    test("uses daylight time on the day after the clocks spring forward", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2026-03-09T12:30:00",
      });

      expect(prediction.arrivalTime.toISOString()).toBe("2026-03-09T17:30:00.000Z");
      expect(prediction.arrivalString).toBe("12:30 p.m.");
    });
  });

  describe("predictionAge", () => {
    test("returns seconds since prediction time", () => {
      const prediction = parsePrediction({
        ...MOCK_ATTRIBUTES,
        arrT: "2014-10-07T14:50:27",
        prdt: "2014-10-07T14:49:27",
      });

      expect(prediction.predictionAge).toBe(60);
    });
  });
});

describe("asDate", () => {
  test("throws on a string that is not a date", () => {
    expect(() => asDate("not a date")).toThrow("Not a date string");
  });

  test("uses the first occurrence of a repeated hour when the clocks go back", () => {
    expect(asDate("2026-11-01T01:30:00").toISOString()).toBe("2026-11-01T06:30:00.000Z");
  });

  test("moves past the gap when the clocks spring forward", () => {
    expect(asDate("2026-03-08T02:30:00").toISOString()).toBe("2026-03-08T08:30:00.000Z");
  });
});

describe("formatTime", () => {
  test("uses midnight and noon for the top of the day", () => {
    expect(formatTime(asDate("2026-01-15T00:00:00"))).toBe("midnight");
    expect(formatTime(asDate("2026-01-15T12:00:00"))).toBe("noon");
  });

  test("omits minutes at the top of other hours, like Dateline did", () => {
    expect(formatTime(asDate("2026-01-15T08:00:00"))).toBe("8 a.m.");
    expect(formatTime(asDate("2026-07-01T13:00:00"))).toBe("1 p.m.");
  });

  test("pads single-digit minutes", () => {
    expect(formatTime(asDate("2026-01-15T08:05:00"))).toBe("8:05 a.m.");
  });

  test("uses 12 for the hour at midnight and noon when minutes are present", () => {
    expect(formatTime(asDate("2026-01-15T00:15:00"))).toBe("12:15 a.m.");
    expect(formatTime(asDate("2026-01-15T12:15:00"))).toBe("12:15 p.m.");
  });
});
