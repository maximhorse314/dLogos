import { PickerPage, type StepRouteProps } from "./_components/StepPage";

/** Step one, the picker: built at deploy; the URL's picks and rail state are applied in the browser (`PickerPage`). */
export default function NominatePage(route: StepRouteProps) {
  return <PickerPage route={route} />;
}
