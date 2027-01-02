import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { WalkInVisitorModal } from "./WalkInVisitorModal";

describe("WalkInVisitorModal", () => {
  it("retains the visitor name when adding fails", async () => {
    function FailureHarness() {
      const [error, setError] = useState("");
      return (
        <WalkInVisitorModal
          busy={false}
          error={error}
          onClose={() => undefined}
          onAdd={async () => {
            setError("The visitor could not be added.");
            return false;
          }}
        />
      );
    }

    render(<FailureHarness />);
    fireEvent.change(screen.getByLabelText("First name"), {
      target: { value: "Jamie" },
    });
    fireEvent.change(screen.getByLabelText("Last name"), {
      target: { value: "Walkin" },
    });
    fireEvent.change(screen.getByLabelText("Birthdate"), {
      target: { value: "1998-06-14" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add newcomer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The visitor could not be added.",
    );
    expect(screen.getByLabelText("First name")).toHaveValue("Jamie");
    expect(screen.getByLabelText("Last name")).toHaveValue("Walkin");
  });

  it("requires first name, last name, and birthdate", async () => {
    render(
      <WalkInVisitorModal
        busy={false}
        error=""
        onClose={() => undefined}
        onAdd={async () => true}
      />,
    );
    expect(screen.getByRole("button", { name: "Add newcomer" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("First name"), {
      target: { value: "Alex" },
    });
    fireEvent.change(screen.getByLabelText("Last name"), {
      target: { value: "Visitor" },
    });
    fireEvent.change(screen.getByLabelText("Birthdate"), {
      target: { value: "1995-04-18" },
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Add newcomer" })).toBeEnabled(),
    );
  });

  const fill = () => {
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText("Last name"), { target: { value: "Reyes" } });
    fireEvent.change(screen.getByLabelText("Birthdate"), { target: { value: "1995-05-05" } });
  };

  it("warns about missing contact details without blocking", () => {
    render(<WalkInVisitorModal busy={false} error="" onClose={() => undefined} onAdd={async () => true} />);
    fill();
    expect(screen.getByRole("note")).toHaveTextContent("No contact details yet.");
    expect(screen.getByRole("button", { name: "Add newcomer" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Mobile number"), { target: { value: "0917" } });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it("reuses a certain match without asking", async () => {
    const match = { personId: "p1", contactId: null, name: "Ana Reyes", reasons: [] };
    const onAdd = vi.fn().mockResolvedValue(true);
    const onClose = vi.fn();
    render(<WalkInVisitorModal busy={false} error="" onClose={onClose} onAdd={onAdd}
      onCheck={async () => ({ status: "match", matches: [match] })} />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Add newcomer" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ firstName: "Ana" }), match);
  });

  it("asks about a possible match and keeps the details on Back", async () => {
    const match = { personId: null, contactId: "c1", name: "Ana R", reasons: ["phone" as const] };
    const onAdd = vi.fn().mockResolvedValue(true);
    render(<WalkInVisitorModal busy={false} error="" onClose={() => undefined} onAdd={onAdd}
      onCheck={async () => ({ status: "possible", matches: [match] })} />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Add newcomer" }));
    expect(await screen.findByText("In Outreach · Same phone")).toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("First name")).toHaveValue("Ana");
    fireEvent.click(screen.getByRole("button", { name: "Add newcomer" }));
    fireEvent.click(await screen.findByRole("button", { name: "Different person, add new" }));
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ lastName: "Reyes" }), undefined));
  });
});
