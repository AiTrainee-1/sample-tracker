import { Loader } from "@/components/brand/loader";

export default function Loading() {
  return (
    <div className="grid min-h-[70vh] place-items-center">
      <Loader label="Loading…" />
    </div>
  );
}
