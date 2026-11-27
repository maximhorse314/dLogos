"use client";

import { useEffect, useState } from "react";

const ClientOnly = <P extends {}>(Component: React.ComponentType<P>) => {
  return function ClientComponent(props: P) {
    const [hasMounted, setHasMounted] = useState(false);

    useEffect(() => {
      setHasMounted(true);
    }, []);

    if (!hasMounted) {
      return null;
    }

    return <Component {...props} />;
  };
};

export default ClientOnly;
