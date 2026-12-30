import { drawLogo } from "@hikairn/app/stones";

export const GET = () => new Response(drawLogo(), { headers: { "Content-Type": "image/svg+xml" } });
