/**
 * Checks the R2 configuration end to end: presigned PUT (as the browser does it),
 * ranged GET, presigned GET and delete. Run: pnpm probe:r2
 * Requires R2_* in .env. Uses a throwaway key under `probe/`.
 */
import { deleteObjects, getObjectRange, presignGet, presignPut } from "@/lib/r2";

async function main(): Promise<void> {
  const key = `probe/${Date.now()}.pdf`;
  const body = new TextEncoder().encode("%PDF-1.4\n% probe\n");

  const putUrl = await presignPut({
    key,
    contentType: "application/pdf",
    contentLength: body.length,
  });
  const put = await fetch(putUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/pdf" },
    body,
  });
  console.log("presigned PUT:", put.status);
  if (!put.ok) throw new Error(await put.text());

  // A different size must be rejected because Content-Length is signed.
  const tampered = await fetch(putUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/pdf" },
    body: new Uint8Array(body.length + 10),
  });
  console.log("tampered PUT rejected:", !tampered.ok, tampered.status);

  const head = await getObjectRange(key, 5);
  console.log("magic bytes:", new TextDecoder().decode(head));

  const getUrl = await presignGet({ key, downloadName: "probe.pdf", expiresInSeconds: 60 });
  const get = await fetch(getUrl);
  console.log("presigned GET:", get.status, get.headers.get("content-disposition"));

  await deleteObjects([key]);
  console.log("deleted:", key);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
