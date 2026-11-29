import {
  eventsForBoard,
  type Manifest,
  type ManifestMedia,
  type ManifestPromotion,
  type Slide,
} from "@pulse/shared";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useNow, usePlayerUI, useScale } from "../context";
import {
  formatDate,
  formatLongDate,
  formatRate,
  formatShortDate,
  formatTime,
  sameLocalDay,
} from "../format";
import { BrandBar, SlideFrame } from "./chrome";
import { WeatherPanel } from "./weather";

type Of<T extends Slide["template"]> = Extract<Slide, { template: T }>;

interface SlideProps<T extends Slide["template"]> {
  manifest: Manifest;
  slide: Of<T>;
  /** Visible right now (preloaded slides render with active=false). */
  active: boolean;
  onVideoEnd?: () => void;
}

const CURRENCY_NAMES: Record<string, string> = {
  USD: "US Dollar",
  EUR: "Euro",
  GBP: "British Pound",
  AED: "UAE Dirham",
  CHF: "Swiss Franc",
  JPY: "Japanese Yen",
  CNY: "Chinese Yuan",
  INR: "Indian Rupee",
  ZAR: "South African Rand",
  CAD: "Canadian Dollar",
  AUD: "Australian Dollar",
  TZS: "Tanzanian Shilling",
  UGX: "Ugandan Shilling",
  RWF: "Rwandan Franc",
};

const OUTLET_LABELS: Record<string, string> = {
  restaurant: "Restaurant",
  bar: "Bar",
  spa: "Spa",
  pool: "Pool",
  rooms: "Rooms",
  conference: "Conference",
  other: "Offer",
};

/** Full-bleed image or video. */
function MediaFill({
  media,
  fit,
  active,
  onEnd,
}: {
  media: ManifestMedia;
  fit: "cover" | "contain";
  active: boolean;
  onEnd?: () => void;
}) {
  const { media: host, volume } = usePlayerUI();
  if (media.kind === "video") {
    return (
      <host.Video
        uri={media.url}
        posterUri={media.posterUrl}
        fit={fit}
        playing={active}
        muted={volume === 0}
        onEnd={onEnd}
        style={StyleSheet.absoluteFill}
      />
    );
  }
  return <host.Image uri={media.url} fit={fit} style={StyleSheet.absoluteFill} />;
}

// ── Media ───────────────────────────────────────────────────────────────────
export function MediaSlide({ manifest, slide, active, onVideoEnd }: SlideProps<"media">) {
  const media = manifest.media[slide.mediaId];
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }]}>
      {media && (
        <MediaFill media={media} fit={slide.options.fit} active={active} onEnd={onVideoEnd} />
      )}
    </View>
  );
}

// ── Welcome ─────────────────────────────────────────────────────────────────
export function WelcomeSlide({ manifest, slide }: SlideProps<"welcome">) {
  const { theme, timezone, logoUri, media: host } = usePlayerUI();
  const { s } = useScale();
  const now = useNow(1000);
  const bg = slide.options.backgroundMediaId
    ? manifest.media[slide.options.backgroundMediaId]
    : undefined;
  return (
    <SlideFrame>
      {bg && bg.kind === "image" && (
        <host.Image uri={bg.url} fit="cover" style={StyleSheet.absoluteFill} />
      )}
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: bg ? "rgba(0,0,0,0.45)" : "transparent" },
        ]}
      />
      <View style={[styles.center, { padding: s(120) }]}>
        {logoUri && (
          <host.Image
            uri={logoUri}
            fit="contain"
            style={{ width: s(420), height: s(160), marginBottom: s(56) }}
          />
        )}
        <Text
          style={{
            color: theme.colors.text,
            fontSize: s(120),
            fontWeight: "800",
            textAlign: "center",
          }}
          numberOfLines={2}
          adjustsFontSizeToFit
        >
          {slide.options.heading}
        </Text>
        {slide.options.subheading ? (
          <Text
            style={{
              color: theme.colors.primary,
              fontSize: s(52),
              marginTop: s(28),
              textAlign: "center",
            }}
            numberOfLines={2}
          >
            {slide.options.subheading}
          </Text>
        ) : null}
        <Text
          style={{
            color: theme.colors.textMuted,
            fontSize: s(34),
            marginTop: s(72),
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatLongDate(now, timezone)} · {formatTime(now, timezone)}
        </Text>
      </View>
    </SlideFrame>
  );
}

// ── Clock ───────────────────────────────────────────────────────────────────
export function ClockSlide({ slide }: SlideProps<"clock">) {
  const { theme, timezone, propertyName, weather } = usePlayerUI();
  const { s, portrait } = useScale();
  const now = useNow(1000);
  const forecast = slide.options?.showWeather && weather ? weather : null;
  if (forecast) {
    return (
      <SlideFrame>
        <View
          style={{
            flex: 1,
            flexDirection: portrait ? "column" : "row",
            alignItems: "center",
            justifyContent: "space-evenly",
            padding: s(80),
          }}
        >
          <View style={{ alignItems: portrait ? "center" : "flex-start" }}>
            <Text
              style={{
                color: theme.colors.text,
                fontSize: s(220),
                fontWeight: "200",
                fontVariant: ["tabular-nums"],
                letterSpacing: s(-4),
              }}
            >
              {formatTime(now, timezone)}
            </Text>
            <Text style={{ color: theme.colors.primary, fontSize: s(56), fontWeight: "600" }}>
              {formatLongDate(now, timezone)}
            </Text>
            <Text style={{ color: theme.colors.textMuted, fontSize: s(32), marginTop: s(28) }}>
              {propertyName}
            </Text>
          </View>
          <WeatherPanel weather={forecast} />
        </View>
      </SlideFrame>
    );
  }
  return (
    <SlideFrame>
      <View style={styles.center}>
        <Text
          style={{
            color: theme.colors.text,
            fontSize: s(300),
            fontWeight: "200",
            fontVariant: ["tabular-nums"],
            letterSpacing: s(-6),
          }}
        >
          {formatTime(now, timezone)}
        </Text>
        <Text style={{ color: theme.colors.primary, fontSize: s(64), fontWeight: "600" }}>
          {formatLongDate(now, timezone)}
        </Text>
        <Text style={{ color: theme.colors.textMuted, fontSize: s(36), marginTop: s(48) }}>
          {propertyName}
        </Text>
      </View>
    </SlideFrame>
  );
}

// ── Events board ────────────────────────────────────────────────────────────
export function EventsBoardSlide({ manifest, slide, active }: SlideProps<"events_board">) {
  const { theme, timezone, media: host } = usePlayerUI();
  const { s, portrait } = useScale();
  const now = useNow(30_000);
  const events = eventsForBoard(
    manifest,
    { range: slide.options.range, venueId: slide.options.venueId },
    now,
  );
  const maxRows = portrait ? 9 : 6;
  // More events than fit: page through them while the slide is on screen.
  const pages = Math.max(1, Math.ceil(events.length / maxRows));
  const pageMs = Math.max(6_000, (slide.durationSec * 1000) / pages);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active || pages <= 1) return;
    const id = setInterval(() => setTick((t) => t + 1), pageMs);
    return () => clearInterval(id);
  }, [active, pages, pageMs]);
  const page = tick % pages;
  const shown = events.slice(page * maxRows, (page + 1) * maxRows);
  const title =
    slide.options.title ?? (slide.options.range === "today" ? "Today's events" : "Upcoming events");
  return (
    <SlideFrame>
      <BrandBar title={title} />
      <View style={{ flex: 1, paddingHorizontal: s(80), paddingBottom: s(56) }}>
        {shown.map((e, i) => {
          const live = new Date(e.startAt) <= now && now < new Date(e.endAt);
          const logo = e.hostLogoMediaId ? manifest.media[e.hostLogoMediaId] : undefined;
          return (
            <View
              key={e.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: i % 2 === 0 ? theme.colors.surface : "transparent",
                borderRadius: s(theme.radius),
                paddingVertical: s(22),
                paddingHorizontal: s(32),
                marginBottom: s(12),
                borderLeftWidth: s(8),
                borderLeftColor: live ? theme.colors.success : theme.colors.primary,
              }}
            >
              <View style={{ width: portrait ? s(250) : s(330) }}>
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: s(40),
                    fontWeight: "700",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatTime(e.startAt, timezone)}–{formatTime(e.endAt, timezone)}
                </Text>
                {!sameLocalDay(e.startAt, now, timezone) && (
                  <Text style={{ color: theme.colors.textMuted, fontSize: s(26) }}>
                    {formatShortDate(e.startAt, timezone)}
                  </Text>
                )}
                {live && (
                  <Text style={{ color: theme.colors.success, fontSize: s(26), fontWeight: "700" }}>
                    Now
                  </Text>
                )}
              </View>
              <View style={{ flex: 1, paddingHorizontal: s(24) }}>
                <Text
                  style={{ color: theme.colors.text, fontSize: s(44), fontWeight: "700" }}
                  numberOfLines={1}
                >
                  {e.title}
                </Text>
                {(e.hostName || e.description) && (
                  <Text
                    style={{ color: theme.colors.textMuted, fontSize: s(28) }}
                    numberOfLines={1}
                  >
                    {[e.hostName, e.description].filter(Boolean).join(" · ")}
                  </Text>
                )}
              </View>
              {e.venue && (
                <Text
                  style={{
                    color: theme.colors.primary,
                    fontSize: s(36),
                    fontWeight: "700",
                    maxWidth: s(420),
                    textAlign: "right",
                  }}
                  numberOfLines={1}
                >
                  {e.venue}
                </Text>
              )}
              {logo && (
                <host.Image
                  uri={logo.url}
                  fit="contain"
                  style={{ width: s(140), height: s(70), marginLeft: s(24) }}
                />
              )}
            </View>
          );
        })}
        {pages > 1 && (
          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: s(30),
              marginTop: s(8),
              textAlign: "right",
            }}
          >
            Page {page + 1} of {pages}
          </Text>
        )}
      </View>
    </SlideFrame>
  );
}

// ── Promotion ───────────────────────────────────────────────────────────────
export function PromoSlide({ manifest, slide, active, onVideoEnd }: SlideProps<"promo">) {
  const promo: ManifestPromotion | undefined = manifest.promotions[slide.promotionId];
  const { theme, timezone } = usePlayerUI();
  const { s, portrait } = useScale();
  if (!promo) return <SlideFrame>{null}</SlideFrame>;
  const media = promo.mediaId ? manifest.media[promo.mediaId] : undefined;
  return (
    <SlideFrame>
      <View style={{ flex: 1, flexDirection: portrait ? "column" : "row" }}>
        {media && (
          <View style={{ flex: portrait ? 1.1 : 1.35, overflow: "hidden" }}>
            <MediaFill media={media} fit="cover" active={active} onEnd={onVideoEnd} />
          </View>
        )}
        <View style={{ flex: 1, justifyContent: "center", padding: s(88) }}>
          <View
            style={{
              alignSelf: "flex-start",
              backgroundColor: theme.colors.primary,
              borderRadius: s(999),
              paddingHorizontal: s(28),
              paddingVertical: s(10),
              marginBottom: s(36),
            }}
          >
            <Text
              style={{
                color: theme.colors.primaryContrast,
                fontSize: s(30),
                fontWeight: "800",
                letterSpacing: s(2),
              }}
            >
              {(OUTLET_LABELS[promo.outlet] ?? "Offer").toUpperCase()}
            </Text>
          </View>
          <Text
            style={{
              color: theme.colors.text,
              fontSize: s(media ? 84 : 110),
              fontWeight: "800",
              lineHeight: s(media ? 96 : 124),
            }}
            numberOfLines={4}
            adjustsFontSizeToFit
          >
            {promo.title}
          </Text>
          {promo.details ? (
            <Text
              style={{
                color: theme.colors.textMuted,
                fontSize: s(42),
                marginTop: s(28),
                lineHeight: s(56),
              }}
              numberOfLines={4}
            >
              {promo.details}
            </Text>
          ) : null}
          {promo.priceText ? (
            <Text
              style={{
                color: theme.colors.primary,
                fontSize: s(76),
                fontWeight: "800",
                marginTop: s(40),
              }}
              numberOfLines={1}
            >
              {promo.priceText}
            </Text>
          ) : null}
          {promo.validTo ? (
            <Text style={{ color: theme.colors.textMuted, fontSize: s(30), marginTop: s(32) }}>
              Until {formatDate(promo.validTo, timezone)}
            </Text>
          ) : null}
          {promo.terms ? (
            <Text
              style={{
                color: theme.colors.textMuted,
                fontSize: s(22),
                marginTop: s(20),
                opacity: 0.8,
              }}
              numberOfLines={3}
            >
              {promo.terms}
            </Text>
          ) : null}
        </View>
      </View>
    </SlideFrame>
  );
}

// ── Forex board ─────────────────────────────────────────────────────────────
export function ForexBoardSlide({ manifest, slide }: SlideProps<"forex_board">) {
  const { theme, timezone } = usePlayerUI();
  const { s, portrait } = useScale();
  const fx = manifest.forex;
  const rates = fx?.rates ?? [];
  const cols = !portrait && rates.length > 7 ? 2 : 1;
  const perCol = Math.ceil(rates.length / cols);
  const columns = Array.from({ length: cols }, (_, c) => rates.slice(c * perCol, (c + 1) * perCol));
  const header = (
    <View style={{ flexDirection: "row", paddingHorizontal: s(32), marginBottom: s(12) }}>
      <Text
        style={[{ flex: 1.6, color: theme.colors.textMuted, fontSize: s(28), fontWeight: "700" }]}
      >
        CURRENCY
      </Text>
      <Text
        style={[
          {
            flex: 1,
            color: theme.colors.textMuted,
            fontSize: s(28),
            fontWeight: "700",
            textAlign: "right",
          },
        ]}
      >
        WE BUY
      </Text>
      <Text
        style={[
          {
            flex: 1,
            color: theme.colors.textMuted,
            fontSize: s(28),
            fontWeight: "700",
            textAlign: "right",
          },
        ]}
      >
        WE SELL
      </Text>
    </View>
  );
  return (
    <SlideFrame>
      <BrandBar title={slide.options.title ?? "Exchange rates"} />
      <View style={{ flex: 1, flexDirection: "row", paddingHorizontal: s(80), gap: s(48) }}>
        {columns.map((col, ci) => (
          <View key={ci} style={{ flex: 1 }}>
            {header}
            {col.map((r, i) => (
              <View
                key={r.code}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: i % 2 === 0 ? theme.colors.surface : "transparent",
                  borderRadius: s(theme.radius),
                  paddingHorizontal: s(32),
                  paddingVertical: s(cols === 2 ? 18 : 22),
                }}
              >
                <View style={{ flex: 1.6, flexDirection: "row", alignItems: "baseline" }}>
                  <Text
                    style={{
                      color: theme.colors.text,
                      fontSize: s(52),
                      fontWeight: "800",
                      width: s(150),
                    }}
                  >
                    {r.code}
                  </Text>
                  <Text
                    style={{ color: theme.colors.textMuted, fontSize: s(28) }}
                    numberOfLines={1}
                  >
                    {CURRENCY_NAMES[r.code] ?? ""}
                  </Text>
                </View>
                <Text
                  style={{
                    flex: 1,
                    color: theme.colors.text,
                    fontSize: s(52),
                    fontWeight: "600",
                    textAlign: "right",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatRate(r.buy)}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    color: theme.colors.primary,
                    fontSize: s(52),
                    fontWeight: "700",
                    textAlign: "right",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatRate(r.sell)}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
      <View
        style={{
          paddingHorizontal: s(80),
          paddingBottom: s(48),
          flexDirection: "row",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ color: theme.colors.textMuted, fontSize: s(26) }}>
          Rates in Kenya Shillings (KES)
          {fx?.updatedAt
            ? ` · Updated ${formatShortDate(fx.updatedAt, timezone)} ${formatTime(fx.updatedAt, timezone)}`
            : ""}
        </Text>
        {fx?.note ? (
          <Text style={{ color: theme.colors.textMuted, fontSize: s(26) }}>{fx.note}</Text>
        ) : null}
      </View>
    </SlideFrame>
  );
}

/** Shown when nothing is scheduled: never a blank screen. */
export function FallbackSlide() {
  const { theme, propertyName, logoUri, timezone, media: host } = usePlayerUI();
  const { s } = useScale();
  const now = useNow(1000);
  return (
    <SlideFrame>
      <View style={styles.center}>
        {logoUri ? (
          <host.Image
            uri={logoUri}
            fit="contain"
            style={{ width: s(480), height: s(180), marginBottom: s(48) }}
          />
        ) : (
          <Text
            style={{
              color: theme.colors.text,
              fontSize: s(96),
              fontWeight: "800",
              textAlign: "center",
            }}
          >
            {propertyName}
          </Text>
        )}
        <Text style={{ color: theme.colors.primary, fontSize: s(64), fontWeight: "300" }}>
          Welcome
        </Text>
        <Text
          style={{
            color: theme.colors.textMuted,
            fontSize: s(36),
            marginTop: s(48),
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatLongDate(now, timezone)} · {formatTime(now, timezone)}
        </Text>
      </View>
    </SlideFrame>
  );
}

/** Render any slide by template. */
export function SlideView(props: {
  manifest: Manifest;
  slide: Slide;
  active: boolean;
  onVideoEnd?: () => void;
}) {
  const { slide } = props;
  switch (slide.template) {
    case "media":
      return <MediaSlide {...props} slide={slide} />;
    case "promo":
      return <PromoSlide {...props} slide={slide} />;
    case "events_board":
      return <EventsBoardSlide {...props} slide={slide} />;
    case "forex_board":
      return <ForexBoardSlide {...props} slide={slide} />;
    case "welcome":
      return <WelcomeSlide {...props} slide={slide} />;
    case "clock":
      return <ClockSlide {...props} slide={slide} />;
  }
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
