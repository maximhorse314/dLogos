"use client";

import dynamic from "next/dynamic";

const ReactLottiePlayer = dynamic(
  async () => {
    const ReactLottie = await import("@lottiefiles/react-lottie-player");
    return ReactLottie.Player;
  },
  { ssr: false }
);

export default ReactLottiePlayer;