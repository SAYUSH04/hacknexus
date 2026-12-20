"use client";

import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RetryButton() {
  return <Button onClick={() => location.reload()}><RotateCw /> Try again</Button>;
}
