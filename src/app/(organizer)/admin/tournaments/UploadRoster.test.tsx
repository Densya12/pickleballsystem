import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UploadRoster } from "./UploadRoster";
import { importUploadedRosterAction } from "./actions";
import type { UploadRow } from "@/lib/tournament/upload/types";

vi.mock("next/navigation",() => ({useRouter:() => ({refresh:vi.fn()})}));
vi.mock("./actions",() => ({importUploadedRosterAction:vi.fn()}));
const rows:UploadRow[] = [
  {entry:{name:"Niño",players:["José","Zoë"]},source:{page:1,row:2},original:"Niño | José | Zoë",issues:["pdfLayout"],reviewed:false},
  {entry:{name:"東京",players:["李小龍"]},source:{page:1,row:3},original:"東京 | 李小龍",issues:["pdfLayout"],reviewed:false},
];
beforeEach(() => {
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,json:async() => ({rows:structuredClone(rows)})}));
  Object.defineProperty(URL,"createObjectURL",{configurable:true,value:vi.fn(() => "blob:local-source")});
  Object.defineProperty(URL,"revokeObjectURL",{configurable:true,value:vi.fn()});
});
afterEach(() => {vi.unstubAllGlobals();vi.clearAllMocks();});
async function openPreview() {
  render(<UploadRoster tournamentId="dummy" revision={1} teams={[]} />);
  fireEvent.change(screen.getByLabelText("Roster file"),{target:{files:[new File(["dummy"],"names.pdf")]}});
  fireEvent.click(screen.getByRole("button",{name:"Extract preview"}));
  return await screen.findByRole("region",{name:"Review uploaded roster"});
}
it("T1b requires every uncertain row to be reviewed and resets all acknowledgements after any preview edit",async() => {
  const preview=await openPreview();
  const first=within(preview).getByRole("group",{name:"Row 1"});
  const second=within(preview).getByRole("group",{name:"Row 2"});
  const save=within(preview).getByRole("button",{name:"Import reviewed entries"});
  expect(save).toBeDisabled();
  expect(within(preview).getByText("2 teams · 3 player entries")).toBeInTheDocument();
  fireEvent.click(within(first).getByRole("checkbox"));
  expect(save).toBeDisabled();
  fireEvent.click(within(second).getByRole("checkbox"));
  expect(save).toBeEnabled();
  fireEvent.change(within(first).getByRole("textbox",{name:"Team or barangay name"}),{target:{value:"Niño corrected by admin"}});
  expect(within(first).getByRole("checkbox")).not.toBeChecked();
  expect(within(second).getByRole("checkbox")).not.toBeChecked();
  expect(save).toBeDisabled();
  expect(importUploadedRosterAction).not.toHaveBeenCalled();
});
it("T1b changing the source file clears its preview and releases its old comparison URL",async() => {
  await openPreview();
  fireEvent.change(screen.getByLabelText("Roster file"),{target:{files:[new File(["new"],"replacement.csv")]}});
  await waitFor(() => expect(screen.queryByRole("region",{name:"Review uploaded roster"})).not.toBeInTheDocument());
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:local-source");
  expect(importUploadedRosterAction).not.toHaveBeenCalled();
});
