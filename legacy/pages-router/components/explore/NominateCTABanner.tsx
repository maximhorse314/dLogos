import { Text } from "@/components/ui/atoms/typography/Text";
import { Button } from "@/components/ui/atoms/button/Button";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";

export function NominateCTABanner() {
  const engage = useNominateFlow();
  return (
    <div className="rounded-2xl mb-12 overflow-hidden bg-gradient-to-br from-[#201358] to-[#36208D] border border-dld-violet/15 p-8 md:p-10 flex flex-col md:flex-row items-center justify-between gap-6">
      <div className="flex-1">
        <Text variant="h4" className="font-extrabold text-white mb-2.5 leading-tight">
          Don&apos;t see the conversation you want?
        </Text>
        <Text variant="bodyM" className="text-white/60 leading-relaxed max-w-xl">
          Nominate a guest for any podcast. Add why the episode matters, what questions
          should be asked, and rally others to make it happen.
        </Text>
      </div>
      <Button
        variant="primary"
        size="lg"
        className="shadow-lg shadow-dld-violet/40 whitespace-nowrap flex-shrink-0"
        onClick={() =>
          engage.open({
            intent: ENGAGE_INTENTS.START_CAMPAIGN,
            deferAuthUntilSubmit: true,
          })
        }
      >
        Nominate a guest →
      </Button>
      {engage.modal}
    </div>
  );
}
