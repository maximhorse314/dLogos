import { Fade } from "./Fade";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";

interface PillarBlockProps {
  number: string;
  title: string;
  description: string;
  delay?: number;
}

export function PillarBlock({ number, title, description, delay = 0 }: PillarBlockProps) {
  return (
    <Fade delay={delay}>
      <div className="flex gap-5 mb-10">
        <div
          className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center font-mono text-lg font-bold text-dld-violet"
          style={{
            background: `linear-gradient(135deg, ${VIOLET}33, ${BRIGHT_PURPLE}22)`,
            border: `1px solid ${VIOLET}44`,
          }}
        >
          {number}
        </div>
        <div>
          <h4 className="font-author text-xl font-bold text-dld-white mb-2 leading-tight">
            {title}
          </h4>
          <p className="font-dm-sans text-[15px] leading-[1.7] text-dld-white/60 m-0 max-w-[520px]">
            {description}
          </p>
        </div>
      </div>
    </Fade>
  );
}
