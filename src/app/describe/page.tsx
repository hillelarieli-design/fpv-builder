import type { Metadata } from "next";
import { DescribeBuilder } from "./DescribeBuilder";

export const metadata: Metadata = {
  title: "Describe your quad · FPV Builder",
  description: "Say or type the quad you want; get a complete build where every part fits every other.",
};

/** A static page: the `?q=` sentence is read in the browser (DescribeBuilder), not on a server. */
export default function DescribePage() {
  return <DescribeBuilder />;
}
