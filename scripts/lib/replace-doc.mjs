const READ_ATTEMPTS = 10;
const READ_INTERVAL_MS = 3000;

/** Replaces a document and confirms the new revision landed (rc SDKs differ on who bumps it). */
export async function replaceDoc(ctx, who, type, current, properties) {
  const document = new ctx.sdkMod.Document({
    properties, documentTypeName: type, dataContractId: ctx.contractId, ownerId: who.identityId,
    revision: BigInt(current.$revision) + 1n, id: current.$id,
  });
  await ctx.sdk.documents.replace({ document, identityKey: who.key, signer: who.signer });
  // The node answering the read may not have the new block yet: poll before calling it lost.
  let lastError;
  for (let i = 0; i < READ_ATTEMPTS; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, READ_INTERVAL_MS));
    try {
      const after = await ctx.sdk.documents.get(ctx.contractId, type, current.$id);
      if (after && Number(after.toJSON().$revision) > Number(current.$revision)) return;
    } catch (e) {
      lastError = e;
    }
  }
  const cause = lastError === undefined ? '' : ` (last read error: ${lastError?.message ?? lastError})`;
  throw new Error(`${type} ${current.$id}: replace did not land${cause}`, { cause: lastError });
}
