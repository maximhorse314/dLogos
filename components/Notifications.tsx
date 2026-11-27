"use client";

import Link from "next/link";
import * as z from "zod";
import useSWR from "swr";
import { twMerge } from "tailwind-merge";
import useMutation from "swr/mutation";
import { BellIcon } from "@radix-ui/react-icons";
import { useEffect } from "react";
import useLocalStorage from "hooks/useLocalStorage";
import { useSupabaseClient } from "@supabase/auth-helpers-react";

// components
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "components/ui/dropdown-menu";
import { Button } from "components/ui/button";
import { Skeleton } from "./ui/skeleton";
import { DISCORD_INVITE_URL } from "@/constants/community";
import { ScrollArea } from "./ui/scroll-area";
import { Avatar, AvatarImage, AvatarFallback } from "./ui/avatar";
import ClientOnly from "./client-only";
import ReactLottiePlayer from "./Player";

// interfaces
import { Notification, NotificationType } from "interfaces/notification";
import { cn } from "utils/utils";

// auth
import { useAuthState } from "@/hooks/useAuthState";
import { getFEAccessToken } from "@/utils/auth";

// utils
import { isMainnet } from "utils/chain";

const notificationReadSchema = z.object({
  intent: z.string(),
  notificationId: z.number(),
});

const updateNotificationRead = async (
  url: string,
  {
    arg,
  }: {
    arg: z.infer<typeof notificationReadSchema>;
  }
) => {
  const token = await getFEAccessToken().catch(() => null);
  if (!token) return;

  return fetch(url, {
    method: "PUT",
    body: JSON.stringify(arg),
    headers: {
      Authorization: `Bearer ${token}`,
    },
  }).then((res) => res.json());
};

const swrKey = "/api/v1/notifications";

interface Props {
  variant?: "desktop" | "mobile";
}

const NotificationBadge = ({ variant = "desktop" }: Props) => {
  const { userInfo } = useAuthState();
  const supabase = useSupabaseClient();
  const { data, isLoading, mutate } = useSWR(userInfo ? swrKey : null, {
    fallbackData: [],
  });
  //const [play] = useSound("/sounds/NotificationRead.wav");
  const { trigger } = useMutation(swrKey, updateNotificationRead, {});

  const [readSplitsNotification, setReadSplitsNotification] = useLocalStorage(
    "splits_notification_read",
    "true"
  );
  const [readDiscordNoticiation, setReadDiscordNoticiation] = useLocalStorage(
    "discord_notification_read",
    "true"
  );
  const [readv1Notification, setReadreadv1Noticiation] = useLocalStorage(
    "readv1_notification_read",
    "true"
  );
  const [testNetNotification, setTestNetNotification] = useLocalStorage(
    "tesnet_tokens_notification_read",
    "true"
  );

  useEffect(() => {
    const channel = supabase
      .channel("realtime notifications")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications" },
        () => {
          //new Audio("/sounds/Notification.wav").play();
          mutate();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [mutate, supabase]);

  const fixedNotifications = [
    {
      id: "discord_invite",
      title: "Are you in our community?",
      avatar: (
        <svg
          fill="#fff"
          width="36"
          height="30"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          className="w-9 h-8 pl-1"
        >
          <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
        </svg>
      ),
      message: () => (
        <>
          Join us on{" "}
          <a
            className="text-blue-500"
            href={DISCORD_INVITE_URL}
            target="_blank"
          >
            Discord
          </a>{" "}
          to meet other dLogos community members.
        </>
      ),
      type: NotificationType.DLOGO_INFO,
      read: Boolean(readDiscordNoticiation === "false"),
      created_at: new Date(),
      updated_at: new Date(),
      onClick: () => {
        setReadDiscordNoticiation("false");
      },
    },
    {
      id: "testnet-helper",
      title: "Need Tokens?",
      avatar: (
        <svg
          width="30"
          height="30"
          viewBox="0 0 30 30"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-9 h-9 pl-1"
        >
          <g clip-path="url(#clip0_11060_16750)">
            <path
              fillRule="evenodd"
              clip-rule="evenodd"
              d="M14.9705 30C23.2711 30 30 23.2843 30 15C30 6.71573 23.2711 0 14.9705 0C7.21388 0 0.829681 5.8643 0.0261688 13.3928H19.8014V16.3393H0C0.67881 23.9961 7.12212 30 14.9705 30Z"
              fill="#0052FF"
            />
          </g>
          <defs>
            <clipPath id="clip0_11060_16750">
              <rect width="30" height="30" fill="white" />
            </clipPath>
          </defs>
        </svg>
      ),
      message: () => (
        <>
          {
            isMainnet ? (
              <>
                Please bridge ETH over to the Base Mainnet: {" "}
                <a
                  className="text-blue-500"
                  href="https://superbridge.app/base"
                  target="_blank"
                >
                  Go to bridge
                </a>
              </>
            ) : (
              <>
                Please visit the{" "}
                <a
                  className="text-blue-500"
                  href="https://docs.base.org/docs/tools/network-faucets/"
                  target="_blank"
                >
                  Base Sepolia Faucet
                </a>{" "}
                to request tokens to your wallet address.
              </>
            )
          }
        </>
      ),
      type: NotificationType.DLOGO_INFO,
      read: Boolean(testNetNotification === "false"),
      created_at: new Date(),
      updated_at: new Date(),
      onClick: () => {
        setTestNetNotification("false");
      },
    },
    {
      id: "oxsplits",
      title: "Split Tokens",
      avatar: (
        <svg
          width="28"
          height="28"
          viewBox="0 0 328 328"
          fill="none"
          className="w-9 h-9 pl-1"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M30.8316 194.752C47.8594 194.752 61.6631 180.948 61.6631 163.921C61.6631 146.893 47.8594 133.089 30.8316 133.089C13.8038 133.089 0 146.893 0 163.921C0 180.948 13.8038 194.752 30.8316 194.752Z"
            fill="currentColor"
          ></path>
          <path
            d="M102.039 190.127C116.512 190.127 128.246 178.394 128.246 163.92C128.246 149.447 116.512 137.714 102.039 137.714C87.5652 137.714 75.832 149.447 75.832 163.92C75.832 178.394 87.5652 190.127 102.039 190.127Z"
            fill="currentColor"
          ></path>
          <path
            d="M173.252 185.503C185.172 185.503 194.834 175.84 194.834 163.92C194.834 152.001 185.172 142.338 173.252 142.338C161.333 142.338 151.67 152.001 151.67 163.92C151.67 175.84 161.333 185.503 173.252 185.503Z"
            fill="currentColor"
          ></path>
          <path
            d="M244.46 180.878C253.825 180.878 261.417 173.286 261.417 163.921C261.417 154.555 253.825 146.963 244.46 146.963C235.095 146.963 227.503 154.555 227.503 163.921C227.503 173.286 235.095 180.878 244.46 180.878Z"
            fill="currentColor"
          ></path>
          <path
            d="M315.667 176.253C322.478 176.253 328 170.732 328 163.921C328 157.109 322.478 151.588 315.667 151.588C308.856 151.588 303.335 157.109 303.335 163.921C303.335 170.732 308.856 176.253 315.667 176.253Z"
            fill="currentColor"
          ></path>
          <path
            d="M66.4353 251.796C80.909 251.796 92.6422 240.063 92.6422 225.59C92.6422 211.116 80.909 199.383 66.4353 199.383C51.9617 199.383 40.2285 211.116 40.2285 225.59C40.2285 240.063 51.9617 251.796 66.4353 251.796Z"
            fill="currentColor"
          ></path>
          <path
            d="M137.648 247.172C149.568 247.172 159.231 237.509 159.231 225.589C159.231 213.67 149.568 204.007 137.648 204.007C125.729 204.007 116.066 213.67 116.066 225.589C116.066 237.509 125.729 247.172 137.648 247.172Z"
            fill="currentColor"
          ></path>
          <path
            d="M208.856 242.547C218.222 242.547 225.814 234.955 225.814 225.59C225.814 216.225 218.222 208.633 208.856 208.633C199.491 208.633 191.899 216.225 191.899 225.59C191.899 234.955 199.491 242.547 208.856 242.547Z"
            fill="currentColor"
          ></path>
          <path
            d="M280.064 237.923C286.875 237.923 292.396 232.401 292.396 225.59C292.396 218.779 286.875 213.257 280.064 213.257C273.252 213.257 267.731 218.779 267.731 225.59C267.731 232.401 273.252 237.923 280.064 237.923Z"
            fill="currentColor"
          ></path>
          <path
            d="M102.039 308.835C113.958 308.835 123.621 299.172 123.621 287.253C123.621 275.334 113.958 265.671 102.039 265.671C90.1194 265.671 80.4568 275.334 80.4568 287.253C80.4568 299.172 90.1194 308.835 102.039 308.835Z"
            fill="currentColor"
          ></path>
          <path
            d="M173.252 304.211C182.618 304.211 190.21 296.619 190.21 287.253C190.21 277.888 182.618 270.296 173.252 270.296C163.887 270.296 156.295 277.888 156.295 287.253C156.295 296.619 163.887 304.211 173.252 304.211Z"
            fill="currentColor"
          ></path>
          <path
            d="M244.46 299.587C251.271 299.587 256.792 294.065 256.792 287.254C256.792 280.443 251.271 274.921 244.46 274.921C237.648 274.921 232.127 280.443 232.127 287.254C232.127 294.065 237.648 299.587 244.46 299.587Z"
            fill="currentColor"
          ></path>
          <path
            d="M66.4353 128.458C80.909 128.458 92.6422 116.725 92.6422 102.252C92.6422 87.7779 80.909 76.0447 66.4353 76.0447C51.9617 76.0447 40.2285 87.7779 40.2285 102.252C40.2285 116.725 51.9617 128.458 66.4353 128.458Z"
            fill="currentColor"
          ></path>
          <path
            d="M137.648 123.834C149.568 123.834 159.231 114.171 159.231 102.252C159.231 90.3321 149.568 80.6694 137.648 80.6694C125.729 80.6694 116.066 90.3321 116.066 102.252C116.066 114.171 125.729 123.834 137.648 123.834Z"
            fill="currentColor"
          ></path>
          <path
            d="M208.856 119.208C218.222 119.208 225.814 111.616 225.814 102.251C225.814 92.8858 218.222 85.2937 208.856 85.2937C199.491 85.2937 191.899 92.8858 191.899 102.251C191.899 111.616 199.491 119.208 208.856 119.208Z"
            fill="currentColor"
          ></path>
          <path
            d="M280.064 114.584C286.875 114.584 292.396 109.062 292.396 102.251C292.396 95.44 286.875 89.9185 280.064 89.9185C273.252 89.9185 267.731 95.44 267.731 102.251C267.731 109.062 273.252 114.584 280.064 114.584Z"
            fill="currentColor"
          ></path>
          <path
            d="M102.039 62.1642C113.958 62.1642 123.621 52.5015 123.621 40.5821C123.621 28.6626 113.958 19 102.039 19C90.1194 19 80.4568 28.6626 80.4568 40.5821C80.4568 52.5015 90.1194 62.1642 102.039 62.1642Z"
            fill="currentColor"
          ></path>
          <path
            d="M173.252 57.5395C182.618 57.5395 190.21 49.9474 190.21 40.5821C190.21 31.2168 182.618 23.6248 173.252 23.6248C163.887 23.6248 156.295 31.2168 156.295 40.5821C156.295 49.9474 163.887 57.5395 173.252 57.5395Z"
            fill="currentColor"
          ></path>
          <path
            d="M244.46 52.9145C251.271 52.9145 256.792 47.393 256.792 40.5819C256.792 33.7708 251.271 28.2493 244.46 28.2493C237.648 28.2493 232.127 33.7708 232.127 40.5819C232.127 47.393 237.648 52.9145 244.46 52.9145Z"
            fill="currentColor"
          ></path>
        </svg>
      ),
      message: () => (
        <>
          We use{" "}
          <a
            className="text-blue-500"
            href="https://docs.splits.org/"
            target="_blank"
          >
            0xSplits
          </a>{" "}
          to distribute rewards. Learn more on their website.
        </>
      ),
      type: NotificationType.DLOGO_INFO,
      read: Boolean(readSplitsNotification === "false"),
      created_at: new Date(),
      updated_at: new Date(),
      onClick: () => {
        setReadSplitsNotification("false");
      },
    },
  ];

  const notifications: Array<Notification> = [
    ...(data?.notifications ?? []),
    ...fixedNotifications,
  ];
  const unreadCount = notifications.filter((n) => n.read === false).length;

  const renderTitle = (notification: Notification) => {
    switch (notification.type) {
      case NotificationType.DLOGO_INFO:
        return notification.title;
      case NotificationType.SPEAKER_REJECTED:
      case NotificationType.SPEAKER_ACCEPTED:
        return "Speaker Status Update";
    }
  };

  const renderBody = (notification: Notification) => {
    switch (notification.type) {
      case NotificationType.DLOGO_INFO:
        return (
          <p className="text-sm text-muted-foreground">
            {typeof notification.message === "string" ? (
              notification.message
            ) : (
              <>{notification.message()}</>
            )}
          </p>
        );
      case NotificationType.SPEAKER_ACCEPTED:
      case NotificationType.SPEAKER_REJECTED:
        return (
          <p
            className="text-sm text-muted-foreground"
            style={{
              wordBreak: "break-word",
            }}
          >
            {notification.message as string}
          </p>
        );
    }
  };

  const renderActions = (notification: Notification) => {
    switch (notification.type) {
      case NotificationType.SPEAKER_ACCEPTED:
      case NotificationType.SPEAKER_REJECTED:
        if (notification.metadata?.logo) {
          return (
            <Button asChild size="sm" variant="outline">
              <Link
                href={`/logo/${notification.metadata.logo.id}?view=Speakers`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Go to Speakers
              </Link>
            </Button>
          );
        }
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={variant === "mobile" ? "ghost" : "outline"}
          className={cn(
            "relative",
            variant === "mobile"
              ? "flex justify-center items-center h-full flex-col text-xs rounded-none"
              : ""
          )}
        >
          {variant === "desktop" ? (
            <span
              suppressHydrationWarning
              className={cn(
                "absolute -top-2 -right-1 hidden rounded-full text-[11px] w-fit h-auto px-2 justify-center items-center",
                unreadCount === 0
                  ? "bg-foreground"
                  : "bg-background flex border"
              )}
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          ) : null}
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className={cn(variant === "mobile" ? "w-6 h-6" : "w-5 h-5")}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M2.25 13.5h3.86a2.25 2.25 0 0 1 2.012 1.244l.256.512a2.25 2.25 0 0 0 2.013 1.244h3.218a2.25 2.25 0 0 0 2.013-1.244l.256-.512a2.25 2.25 0 0 1 2.013-1.244h3.859m-19.5.338V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18v-4.162c0-.224-.034-.447-.1-.661L19.24 5.338a2.25 2.25 0 0 0-2.15-1.588H6.911a2.25 2.25 0 0 0-2.15 1.588L2.35 13.177a2.25 2.25 0 0 0-.1.661Z"
            />
          </svg>
          {variant === "mobile" ? "Notifications" : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent asChild>
        <ScrollArea className="h-96 w-80 rounded-md border">
          <>
            <h4 className="text-sm font-medium leading-none p-4">
              Notifications
            </h4>

            {isLoading ? (
              <div className="grid gap-4">
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
              </div>
            ) : notifications.length === 0 ? (
              <ClientOnly>
                <ReactLottiePlayer
                  autoplay
                  loop
                  src="/lotties/EmptyNotifications.json"
                  style={{ height: "300px", width: "300px" }}
                />
              </ClientOnly>
            ) : (
              <div className="space-y-2">
                {notifications.map((notification) => {
                  return (
                    <button
                      onClick={() => {
                        if (notification.read === true) return;

                        //play();

                        if (notification.onClick) {
                          notification.onClick();
                        } else {
                          trigger({
                            notificationId: notification.id,
                            intent: "read",
                          });
                        }
                      }}
                      className={twMerge(
                        "flex items-center px-1 py-1.5 text-left",
                        notification.read
                          ? ""
                          : "bg-accent/50 hover:bg-accent rounded-sm"
                      )}
                      key={notification.id}
                    >
                      {typeof notification.avatar === "string" ? (
                        <Avatar className="h-9 w-9">
                          <AvatarImage
                            src={
                              notification.avatar ??
                              "https://cdn.discordapp.com/icons/1130611019941695640/db2724a4e186b131a6fc3361a7924d88.webp?size=240"
                            }
                            alt="Avatar"
                          />
                          <AvatarFallback>
                            <div className="w-8 h-8 bg-purple-500" />
                          </AvatarFallback>
                        </Avatar>
                      ) : (
                        notification.avatar
                      )}
                      <div className="ml-4 space-y-1 block">
                        <p className="text-sm font-medium leading-none">
                          {renderTitle(notification)}
                        </p>
                        {renderBody(notification)}
                        <div>{renderActions(notification)}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        </ScrollArea>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default NotificationBadge;
