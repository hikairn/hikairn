import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  type LucideIcon,
  Snowflake,
  Sun,
  Thermometer,
  ThermometerSnowflake,
  Wind,
  WindArrowDown,
} from "lucide-react";
import { Fragment } from "react";
import type { Hourly } from "../data/weather.ts";
import { useI18n } from "../i18n.ts";
import {
  cloudAt,
  datesOf,
  daytime,
  FIRST_HOUR,
  type Hazard,
  hourIn,
  type judgeDay,
  LAST_HOUR,
  type Sky,
  skyOf,
  valuesOf,
} from "./conditions.ts";
import { SOURCES } from "../legal.ts";
import { Answer } from "./Answer.tsx";
import { Card } from "./Card.tsx";
import { Days } from "../ui/days.tsx";
import { Notes } from "../ui/notes.tsx";

interface Props {
  /** Forecast at the highest point, then its altitude. */
  forecast: Hourly;
  highest: number;
  reasons: ReturnType<typeof judgeDay>["reasons"];
  day: number;
  onDay: (day: number) => void;
}

const SKY_ICONS: Record<Sky, LucideIcon> = {
  clear: Sun,
  partly: CloudSun,
  overcast: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
};
const HAZARD_ICONS: Record<Hazard, LucideIcon> = {
  storm: CloudLightning,
  snow: Snowflake,
  gusts: Wind,
  frost: ThermometerSnowflake,
  cloud: CloudFog,
};

/**
 * Services that gather the official warnings and the avalanche bulletins of the countries of
 * Europe.
 */
const OFFICIAL = {
  Meteoalarm: "https://meteoalarm.org",
  "avalanches.org": "https://www.avalanches.org",
};

function SkyIcon({ code, className }: { code: number | null | undefined; className: string }) {
  const { t } = useI18n();
  if (!Number.isFinite(code)) return <span className={className}>?</span>;
  const sky = skyOf(code!);
  const Icon = SKY_ICONS[sky];
  return (
    <Icon role="img" aria-label={t.skies[sky]} className={className}>
      <title>{t.skies[sky]}</title>
    </Icon>
  );
}

/** A source of the map and its license, as the legal page names them. */
function Credit({ id }: { id: (typeof SOURCES)[number]["id"] }) {
  const { license, ...source } = SOURCES.find((source) => source.id === id)!;
  const link = ({ name, address }: typeof source | NonNullable<typeof license>) => (
    <a href={address} target="_blank" rel="noreferrer">
      {name}
    </a>
  );
  return (
    <>
      {link(source)}
      {license && <> ({link(license)})</>}
    </>
  );
}

/** The week at a glance, then the chosen day at the highest point: what to expect, and its hours. */
export function Weather({ forecast, highest, reasons, day, onDay }: Props) {
  const { t, format } = useI18n();
  const hours = daytime(forecast, day).filter((i) => hourIn(forecast.time[i]) % 2 === 0);
  const { degrees, toDegrees, rain, speed } = format.measures;
  const temperature = (celsius: number) => format.number(toDegrees(celsius));
  const columns = [
    [Thermometer, t.temperature, degrees, forecast.temperature_2m, temperature],
    [
      Droplets,
      t.rain,
      rain.unit,
      forecast.precipitation,
      (value: number) => format.number(value / rain.size, rain.digits),
    ],
    [
      WindArrowDown,
      t.steadyWind,
      speed.unit,
      forecast.wind_speed_10m,
      (value: number) => format.number(value / speed.size),
    ],
    [
      Wind,
      t.gusts,
      speed.unit,
      forecast.wind_gusts_10m,
      (value: number) => format.number(value / speed.size),
    ],
    [
      Cloud,
      t.cloudAround,
      "%",
      forecast[cloudAt(highest)],
      (value: number) => format.number(value),
    ],
  ] as const;

  return (
    <>
      <Card>
        <Days dates={datesOf(forecast)} day={day} onDay={onDay}>
          {(i) => {
            const temperatures = valuesOf(forecast, i, "temperature_2m");
            return (
              <>
                <SkyIcon
                  className="my-2 size-5! text-foreground"
                  code={Math.max(...valuesOf(forecast, i, "weather_code"))}
                />
                {temperatures.length > 0 && (
                  <>
                    <span className="font-semibold text-foreground">
                      {temperature(Math.max(...temperatures))}°
                    </span>
                    <span className="text-xs font-normal">
                      {temperature(Math.min(...temperatures))}°
                    </span>
                  </>
                )}
              </>
            );
          }}
        </Days>
      </Card>

      <Card
        title={
          <span className="inline-block first-letter:uppercase">
            {format.day(datesOf(forecast)[day])}
          </span>
        }
        aside={
          <span className="caption">
            {t.weatherTop}, {format.height(highest)}
          </span>
        }
      >
        {reasons.length > 0 && (
          <ul className="grid gap-3">
            {reasons.map(([hazard, reason]) => (
              <Answer key={reason} icon={HAZARD_ICONS[hazard]}>
                {reason}
              </Answer>
            ))}
          </ul>
        )}
        <table className="mt-1 w-full table-fixed text-right tabular-nums">
          <thead className="caption">
            <tr>
              <td className="w-11" />
              <td className="w-9" />
              {columns.map(([Icon, label, unit]) => (
                <th
                  key={label}
                  scope="col"
                  title={`${label}, ${unit}`}
                  aria-label={`${label}, ${unit}`}
                  className="pb-3 font-normal"
                >
                  <Icon className="mb-1 ml-auto size-4" aria-hidden />
                  {unit}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hours.map((i) => (
              <tr key={i} className="border-t">
                <th scope="row" className="py-2 caption text-left font-normal whitespace-nowrap">
                  {hourIn(forecast.time[i])} h
                </th>
                <td>
                  <SkyIcon className="ml-auto size-5" code={forecast.weather_code[i]} />
                </td>
                {columns.map(([, label, , values, write]) => (
                  <td key={label} className={values[i] ? "font-medium" : "text-muted-foreground"}>
                    {values[i] === null ? "?" : write(values[i])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid gap-2">
        <p className="caption">
          {t.official}
          {Object.entries(OFFICIAL).map(([name, address]) => (
            <Fragment key={name}>
              {" "}
              <a href={address} target="_blank" rel="noreferrer">
                {name}
              </a>
            </Fragment>
          ))}
        </p>
        <p className="caption">
          <Credit id="weather" />
        </p>
        <Notes>{[t.computed(FIRST_HOUR, LAST_HOUR)]}</Notes>
      </div>
    </>
  );
}
