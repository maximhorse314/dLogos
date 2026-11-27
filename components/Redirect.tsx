import { useRouter } from "next/router";
import { useEffect } from "react";

interface Props {
  href: string;
}

const Redirect = ({ href }: Props) => {
  const { push, query } = useRouter();

  useEffect(() => {
    push(href);
  }, [href, push, query]);

  return null;
};

export default Redirect;
