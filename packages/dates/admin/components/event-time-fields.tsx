"use client";

import { useState } from "react";
import type { PanelTimeShape } from "../../src/panel";
import { Select } from "./select";

export interface EventTimeInitialValues {
  startsOn: string;
  endsOn: string;
  startsDate: string;
  startsTime: string;
  endsDate: string;
  endsTime: string;
}

export interface EventTimeLabels {
  time: string;
  allDayEvent: string;
  atATime: string;
  timeRange: string;
  startsOn: string;
  endsOnOptional: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

const INPUT =
  "min-h-11 w-full rounded-control border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const LABEL = "flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground";

/**
 * The event time shape selector with only the fields of the selected shape
 * mounted. Keeping the inputs controlled preserves what the user typed when
 * switching back and forth, while the submitted form never carries fields of
 * another shape.
 */
export function EventTimeFields({
  initialShape,
  initialValues,
  labels,
}: {
  initialShape: PanelTimeShape;
  initialValues: EventTimeInitialValues;
  labels: EventTimeLabels;
}) {
  const [shape, setShape] = useState<PanelTimeShape>(initialShape);
  const [startsOn, setStartsOn] = useState(initialValues.startsOn);
  const [endsOn, setEndsOn] = useState(initialValues.endsOn);
  const [startsDate, setStartsDate] = useState(initialValues.startsDate);
  const [startsTime, setStartsTime] = useState(initialValues.startsTime);
  const [endsDate, setEndsDate] = useState(initialValues.endsDate);
  const [endsTime, setEndsTime] = useState(initialValues.endsTime);

  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-3">
      <label className={LABEL}>
        {labels.time}
        <Select
          name="timeShape"
          value={shape}
          onChange={(event) => setShape(event.target.value as PanelTimeShape)}
        >
          <option value="all_day">{labels.allDayEvent}</option>
          <option value="timed">{labels.atATime}</option>
          <option value="range">{labels.timeRange}</option>
        </Select>
      </label>
      {shape === "all_day" ? (
        <div className="flex flex-wrap gap-3" data-time-shape="all_day">
          <label className={`${LABEL} w-44`}>
            {labels.startsOn}
            <input
              type="date"
              name="startsOn"
              value={startsOn}
              onChange={(event) => setStartsOn(event.target.value)}
              className={INPUT}
            />
          </label>
          <label className={`${LABEL} w-44`}>
            {labels.endsOnOptional}
            <input
              type="date"
              name="endsOn"
              value={endsOn}
              onChange={(event) => setEndsOn(event.target.value)}
              className={INPUT}
            />
          </label>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3" data-time-shape={shape}>
          <label className={`${LABEL} w-40`}>
            {labels.startDate}
            <input
              type="date"
              name="startsDate"
              value={startsDate}
              onChange={(event) => setStartsDate(event.target.value)}
              className={INPUT}
            />
          </label>
          <label className={`${LABEL} w-32`}>
            {labels.startTime}
            <input
              type="time"
              name="startsTime"
              value={startsTime}
              onChange={(event) => setStartsTime(event.target.value)}
              className={INPUT}
            />
          </label>
          {shape === "range" ? (
            <>
              <label className={`${LABEL} w-40`}>
                {labels.endDate}
                <input
                  type="date"
                  name="endsDate"
                  value={endsDate}
                  onChange={(event) => setEndsDate(event.target.value)}
                  className={INPUT}
                />
              </label>
              <label className={`${LABEL} w-32`}>
                {labels.endTime}
                <input
                  type="time"
                  name="endsTime"
                  value={endsTime}
                  onChange={(event) => setEndsTime(event.target.value)}
                  className={INPUT}
                />
              </label>
            </>
          ) : null}
        </div>
      )}
    </section>
  );
}
