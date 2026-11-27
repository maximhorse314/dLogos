import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc } from "@/app/_shared/primitives/avatars";

/**
 * The share sheet's 1.91:1 card. Inline styles on purpose: the sheet portals to <body>, outside
 * this page's .root, where module tokens would not resolve (gotchas g106, g216).
 */
export function SharePreview({ name, role, portraitUrl }: { name: string; role: string; portraitUrl: string }) {
  const photo = resolveAvatarSrc(portraitUrl);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 22,
        width: "100%",
        height: "100%",
        padding: "24px 28px",
        background: "radial-gradient(70% 90% at 20% 30%, rgba(255, 204, 95, 0.35), transparent 70%), #fbf6f0",
        color: "#251633",
        fontFamily: "var(--font-author, \"Author\"), sans-serif",
      }}
    >
      <div
        style={{
          flexShrink: 0,
          width: 104,
          height: 104,
          borderRadius: "50%",
          padding: 3,
          background: "linear-gradient(90deg, #947845, #ffcc5f, #e0c995)",
        }}
      >
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            borderRadius: "50%",
            overflow: "hidden",
            border: "3px solid #fbf6f0",
            background: "#f3ece3",
          }}
        >
          {photo ? <AvatarPhoto src={photo} alt="" fill sizes="104px" style={{ objectFit: "cover" }} /> : null}
        </div>
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.1 }}>{name}</div>
        <div style={{ marginTop: 8, fontSize: 14, lineHeight: 1.45, color: "#5f566b" }}>{role}</div>
      </div>
    </div>
  );
}
