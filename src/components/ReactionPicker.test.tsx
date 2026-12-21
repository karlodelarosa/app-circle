import { fireEvent, render, screen } from "@testing-library/react";
import { ReactionPicker } from "./ReactionPicker";

it("includes the visible React label in the accessible name for a new post", () => {
  const onChange = vi.fn();
  render(<ReactionPicker total={0} onChange={onChange} />);
  const button = screen.getByRole("button", { name: /React.*Choose a reaction/ });
  expect(button).toHaveTextContent("React");
  fireEvent.click(button);
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Amen" }));
  expect(onChange).toHaveBeenCalledWith("amen");
});
