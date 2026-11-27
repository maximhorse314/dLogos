import Head from "next/head";
import React from "react";

import { escapeForScriptTag } from "./escapeForScriptTag";

export { escapeForScriptTag };

export function JsonLdScript({ graph }: { graph: object }) {
  return (
    <Head>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(graph)) }}
      />
    </Head>
  );
}
