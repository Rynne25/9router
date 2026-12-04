import { NextResponse } from "next/server";
import { fetchAIStudio2Api } from "@/lib/aistudio2apiClient";
import { getProviderConnections, deleteProviderConnection, updateProviderConnection } from "@/lib/localDb";

export const dynamic = "force-dynamic";

export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const cleanId = decodeURIComponent(id);

    // If body has state ("ready" or "disabled"), set account state
    if (body.state) {
      const res = await fetchAIStudio2Api(
        `/api/accounts/${encodeURIComponent(cleanId)}/state`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state: body.state }),
        },
        request
      );
      const data = await res.json().catch(() => ({}));

      // Also update local connection
      const conns = await getProviderConnections({ provider: "aistudio2api" });
      const matched = conns.find((c) => c.providerSpecificData?.aistudioAccount === cleanId);
      if (matched) {
        await updateProviderConnection(matched.id, {
          isActive: body.state === "ready",
          providerSpecificData: {
            ...(matched.providerSpecificData || {}),
            state: body.state,
          },
        }).catch(() => {});
      }

      return NextResponse.json(data, { status: res.status });
    }

    // Otherwise general account update
    const res = await fetchAIStudio2Api(
      `/api/accounts/${encodeURIComponent(cleanId)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      request
    );
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    const cleanId = decodeURIComponent(id);

    const res = await fetchAIStudio2Api(
      `/api/accounts/${encodeURIComponent(cleanId)}`,
      { method: "DELETE" },
      request
    );

    // Also delete from 9Router local connections
    const conns = await getProviderConnections({ provider: "aistudio2api" });
    const matched = conns.find((c) => c.providerSpecificData?.aistudioAccount === cleanId);
    if (matched) {
      await deleteProviderConnection(matched.id).catch(() => {});
    }

    if (res.status === 204 || res.ok) {
      return new Response(null, { status: 204 });
    }
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}
