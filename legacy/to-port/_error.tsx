import Link from "next/link";
import { Button } from "components/ui/button";
import { ArrowLeftIcon } from "@radix-ui/react-icons";
import type { NextPageContext } from "next";
import NextError from "next/error";

type ErrorPageProps = { statusCode?: number };

const ErrorPage = ({ statusCode }: ErrorPageProps) => {
  return (
    <div className="grid min-h-full place-items-cente px-6 py-24 sm:py-32 lg:px-8">
      <div className="text-center">
        <p className="text-base font-semibold text-indigo-600">
          {statusCode ?? 500}
        </p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-5xl">
          Unexpected Error
        </h1>
        <p className="mt-6">
          Our team has already been notified and we are working on fixing the
          error.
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

// Kept so `_error` still receives a statusCode. The Sentry capture that used to
// live here went with the rest of Sentry; Pages-Router render/data-fetching
// errors are no longer reported to any service.
ErrorPage.getInitialProps = async (contextData: NextPageContext) =>
  NextError.getInitialProps(contextData);

export default ErrorPage;
