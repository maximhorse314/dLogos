import Link from "next/link";
import Head from "next/head";
import { Button } from "components/ui/button";
import { ArrowLeftIcon } from "@radix-ui/react-icons";

const NotFoundPage = () => {
  return (
    <div className="grid min-h-full place-items-cente px-6 py-24 sm:py-32 lg:px-8">
      <Head>
        <title key="title">Page not found | dLogos</title>
        <meta name="robots" content="noindex" key="robots" />
      </Head>
      <div className="text-center">
        <p className="text-base font-semibold text-indigo-600">404</p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-5xl">
          Page not found
        </h1>
        <p className="mt-6">
          Sorry, we couldn’t find the page you’re looking for.
        </p>
        <Button asChild className="mt-10">
          <Link href="/">
            <ArrowLeftIcon className="mr-2 h-4 w-4" />
            Go back home
          </Link>
        </Button>
      </div>
    </div>
  );
};

export default NotFoundPage;
