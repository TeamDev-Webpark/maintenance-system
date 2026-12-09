import { expect, it } from "vitest";
import { serializeCsv } from "@/lib/csv";

it("keeps formula-like text inert while preserving quotes, line breaks and numeric cells", () => {
  expect(serializeCsv([[" =1+1", "ลูกปืน, รุ่น \"A\"", "สอง\nบรรทัด", -5, null]]))
    .toBe(`"' =1+1","ลูกปืน, รุ่น ""A""","สอง\nบรรทัด",-5,`);
});
