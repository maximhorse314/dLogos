import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc, twoInitials } from "@/app/_shared/primitives/avatars";
import { ORBIT_RINGS, orbitRiders } from "../_lib/orbit";
import type { ShowRef } from "../_lib/schema";
import { ShowPlate } from "./ShowPlate";
import s from "./endgame.module.css";

/**
 * The hero's signature (spec §4): the gold-ring portrait at the centre of a tilted orbital
 * plane, the shows of recent appearances riding three rings. Pure CSS 3D: the plane turns
 * (.spin) and every rider counter-turns (.rider), so plates face the viewer and the far side of
 * each ring passes behind the portrait. Decorative: Conversations lists the same shows.
 */
export function Orbit({ name, portraitUrl, shows }: { name: string; portraitUrl: string; shows: ShowRef[] }) {
  const riders = orbitRiders(shows);
  const photo = resolveAvatarSrc(portraitUrl);
  return (
    <div className={s.stage}>
      <div className={s.halo} aria-hidden />
      <div className={s.plane} aria-hidden>
        <div className={s.spin} data-orbit-spin>
          <svg className={s.rings} viewBox="0 0 100 100" focusable="false">
            {ORBIT_RINGS.map((r) => (
              <circle key={r} className={s.ringLine} cx="50" cy="50" r={r * 100} pathLength={1} />
            ))}
            <circle className={`${s.ticks} ${s.ticksMinor}`} cx="50" cy="50" r="50" />
            <circle className={`${s.ticks} ${s.ticksMajor}`} cx="50" cy="50" r="50" />
          </svg>
          {riders.map((rider) => (
            <span key={rider.key} className={s.rider} data-ring={rider.ring} style={{ left: rider.left, top: rider.top }}>
              <span className={s.riderIn} style={{ animationDelay: `${rider.delayMs}ms` }}>
                <ShowPlate show={rider.show} sizes="56px" />
              </span>
            </span>
          ))}
        </div>
      </div>
      <div className={s.portrait}>
        <div className={s.portraitSpacer}>
          <div className={s.portraitPhoto}>
            <span aria-hidden>{twoInitials(name)}</span>
            {photo ? (
              <AvatarPhoto
                src={photo}
                alt={name}
                fill
                sizes="(max-width: 640px) 150px, 212px"
                fetchPriority="high"
                loading="eager"
                className={s.portraitImg}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
