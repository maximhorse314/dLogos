import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ExternalLinkIcon } from "@radix-ui/react-icons";

interface PetitionRequestModalProps {
  trigger: React.ReactNode;
}

export function PetitionRequestModal({ trigger }: PetitionRequestModalProps) {
  const [open, setOpen] = useState(false);
  
  // Direct Tally form URL
  const tallyFormUrl = "https://tally.so/r/mKkzBX";
  
  const handleOpenTallyForm = () => {
    // Open Tally form in a new tab
    window.open(tallyFormUrl, "_blank");
    // Close the modal
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Request to Create a Petition</DialogTitle>
          <DialogDescription>
            You&apos;ll need to fill out a short form to create a petition. We&apos;ll get back to you once your request has been reviewed.

          </DialogDescription>
        </DialogHeader>
        
        <div className="py-4">
          <p className="mb-4">
            Click the button below to open our request form. After submitting it, our team will review your request.
          </p>
          
          <p className="text-sm text-muted-foreground mb-4">
          </p>
        </div>
        
        <DialogFooter>
          <Button onClick={handleOpenTallyForm} className="w-full sm:w-auto">
            Open Request Form
            <ExternalLinkIcon className="ml-2 h-4 w-4" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
} 