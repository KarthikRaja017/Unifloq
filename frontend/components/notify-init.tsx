"use client";
import { useEffect } from "react";
import { initNotifications } from "@/lib/notify";
export function NotifyInit() {
  useEffect(() => { void initNotifications(); }, []);
  return null;
}
