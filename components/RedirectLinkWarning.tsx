// @ts-nocheck
import useSWR from "swr";
import { useState } from "react";
import { GlobeIcon } from "@radix-ui/react-icons";

// components
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "components/ui/alert-dialog";
import { MetaResponse } from "./logo/Discussion";
import { Button, buttonVariants, ButtonProps } from "components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "components/ui/avatar";

interface Props {
  href: string;
  text?: string;
  icon?: React.ReactNode | null;
  trigger?: React.ReactNode;
  fetchIcon?: boolean;
  triggerVariant?: ButtonProps["variant"];
}

export const fetcher = async (url: string) =>
  fetch(
    `https://cdn.iframe.ly/api/v1/iframely?url=${url}&api_key=d155718c86be7d5305ccb6`
  ).then((res) => res.json());

const RedirectLinkWarning = ({
  href,
  text = href,
  icon = null,
  trigger = null,
  fetchIcon = false,
  triggerVariant = "link",
}: Props) => {
  const [urlToUse, setUrlToUse] = useState(href);
  const { data } = useSWR<MetaResponse>(
    [urlToUse],
    fetchIcon ? fetcher : null,
    {
      onSuccess: (data) => {
        if (data.status === 404) {
          const urlObject = new URL(href);
          if (urlObject.origin !== urlToUse) {
            setUrlToUse(urlObject.origin);
          }
        }
      },
    }
  );

  const renderIcon = () => {
    if (fetchIcon) {
      if (data) {
        const image = data?.links.icon.find((image) => {
          if (image.media) {
            if (image.media.width === 32 || image.media.width === 64) {
              return image;
            }
          }

          return image;
        });

        if (image?.href) {
          return (
            <Avatar>
              <AvatarFallback>
                <GlobeIcon className="w-6 h-6" />
              </AvatarFallback>
              <AvatarImage src={image.href} />
            </Avatar>
          );
        }
      }
    }

    return icon;
  };

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        {trigger || (
          <Button
            variant={triggerVariant}
            className="hover:underline px-0 flex gap-1 items-center text-left text-xs text-white"
          >
            {renderIcon()} {text}
          </Button>
        )}
      </AlertDialogTrigger>
      <AlertDialogContent className="block">
        <AlertDialogHeader>
          <AlertDialogTitle>Link Redirect</AlertDialogTitle>
          <AlertDialogDescription className="inline break-words">
            You are about to be redirected to{" "}
            <a
              href={`${href}`}
              target="_blank"
              className="underline text-sky-500"
            >
              {href}
            </a>
            . Are you sure you want to continue?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction asChild>
            <a
              className={buttonVariants({ variant: "default" })}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
            >
              Yes, Continue
            </a>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default RedirectLinkWarning;
