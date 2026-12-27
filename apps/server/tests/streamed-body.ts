export const streamedBody = ({
  chunk,
  chunks,
}: {
  readonly chunk: Uint8Array;
  readonly chunks: number;
}) => {
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull: (controller) => {
        if (sent === chunks) {
          controller.close();
        } else {
          sent++;
          controller.enqueue(chunk);
        }
      },
    },
    { highWaterMark: 0 },
  );

  return { init: { method: "POST", body: stream, duplex: "half" as const }, sent: () => sent };
};
