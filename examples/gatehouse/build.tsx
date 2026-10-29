import { Theme, themes } from "@mortar-build/core";
import { Gate } from "@mortar-build/kit-medieval";

/** A castle gatehouse from kit-medieval: two crenellated towers and an arched gate. */
export default function Gatehouse() {
  return (
    <Theme value={themes.medieval}>
      <Gate width={4} height={6} wallHeight={9} wing={4} />
    </Theme>
  );
}
