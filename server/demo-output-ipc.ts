const messageType = "demo-output-origin";

export function createDemoOutputOriginResolver() {
  const send = process.send?.bind(process);
  if (!send || !process.connected)
    throw new Error("Demo website hosting requires a supervisor IPC channel");

  const pending = new Map<
    string,
    { promise: Promise<string>; finish: (result: string | Error) => void }
  >();
  process.on("message", (message: unknown) => {
    if (
      !message ||
      typeof message !== "object" ||
      !("type" in message) ||
      message.type !== messageType ||
      !("cellId" in message) ||
      typeof message.cellId !== "string"
    )
      return;
    const request = pending.get(message.cellId);
    if (!request) return;
    if ("error" in message)
      request.finish(
        new Error(
          typeof message.error === "string"
            ? message.error
            : "Demo website origin allocation failed",
        ),
      );
    else if ("origin" in message && typeof message.origin === "string")
      request.finish(message.origin);
    else request.finish(new Error("Invalid demo website IPC response"));
  });
  process.once("disconnect", () => {
    const error = new Error("Demo website supervisor disconnected");
    for (const request of pending.values()) request.finish(error);
  });

  return (cellId: string) => {
    const existing = pending.get(cellId);
    if (existing) return existing.promise;
    if (!process.connected)
      return Promise.reject(new Error("Demo website supervisor disconnected"));
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    const finish = (result: string | Error) => {
      if (pending.get(cellId)?.finish !== finish) return;
      pending.delete(cellId);
      clearTimeout(timer);
      if (typeof result === "string") resolve(result);
      else reject(result);
    };
    const timer = setTimeout(() => {
      finish(new Error("Demo website origin allocation timed out"));
    }, 10000).unref();
    pending.set(cellId, { promise, finish });
    send({ type: messageType, cellId }, undefined, undefined, (error) => {
      if (error) finish(error);
    });
    return promise;
  };
}
