"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CloseButton() {
  return (
    <Button
      variant="ghost"
      onClick={() => {
        if (window.opener) window.close();
        else window.location.href = "/reports";
      }}
    >
      <X /> Close
    </Button>
  );
}
