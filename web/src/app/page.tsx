import { redirect } from "next/navigation";

// "/" → Play. The Play screen sends signed-out visitors to /sign-in.
export default function Home() {
  redirect("/play");
}
