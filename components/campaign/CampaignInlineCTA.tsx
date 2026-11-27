"use client";

import { Button } from "@/components/ui/atoms/button/Button";
import { Pencil1Icon } from "@radix-ui/react-icons";
import { Radio } from "lucide-react";

interface CampaignInlineCTAProps {
  hasSigned: boolean;
  onSignClick: () => void;
  onSpreadClick: () => void;
}

export function CampaignInlineCTA({
  hasSigned,
  onSignClick,
  onSpreadClick,
}: CampaignInlineCTAProps) {
  return (
    <div className="hidden lg:flex justify-center">
      {hasSigned ? (
        <Button
          type="button"
          variant="primary"
          size="lg"
          onClick={onSpreadClick}
          className="px-8"
        >
          <Radio className="h-5 w-5" />
          Drive More Dialogue
        </Button>
      ) : (
        <Button
          type="button"
          variant="primary"
          size="lg"
          onClick={onSignClick}
          className="px-8"
        >
          <Pencil1Icon className="h-5 w-5" />
          Add your support
        </Button>
      )}
    </div>
  );
}
