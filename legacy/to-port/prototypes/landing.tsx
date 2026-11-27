import Image from "next/image";
import Link from "next/link";

const stats = [
    { label: "Active Petitions", value: "120+" },
    { label: "Votes Cast", value: "48k" },
    { label: "Podcasts", value: "2.1k" },
];

const features = [
    {
        title: "Nominate Guests",
        desc: "Suggest speakers for your favorite podcasts and rally support.",
    },
    {
        title: "Vote & Share",
        desc: "Back nominations, leave context, and amplify on social in one flow.",
    },
    {
        title: "Host Signals",
        desc: "Surface trending topics, community sentiment, and verified demand.",
    },
];

export default function LandingPrototype() {
    return (
        <div className="max-w-7xl mx-auto w-full">
            {/* Hero */}
            <section className="relative overflow-hidden rounded-2xl border bg-card text-card-foreground">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 p-8 sm:p-12 lg:p-16">
                    <div className="flex flex-col gap-6 justify-center">
                        <span className="inline-flex items-center gap-2 text-xs px-2 py-1 rounded-full border w-fit text-muted-foreground">
                            <span className="h-2 w-2 rounded-full bg-primary" /> New
                        </span>
                        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight">
                            Shape tomorrow’s conversations
                        </h1>
                        <p className="text-base sm:text-lg text-muted-foreground max-w-prose">
                            dLogos lets fans nominate guests, vote with context, and share momentum
                            so podcasters can see verified demand. Turn audience energy into action.
                        </p>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                            <Link href="/podcasts" className="inline-flex justify-center items-center px-5 py-3 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90">
                                Explore Podcasts
                            </Link>
                            <Link href="/start-petition" className="inline-flex justify-center items-center px-5 py-3 rounded-md border font-medium hover:bg-accent hover:text-accent-foreground">
                                Start a Petition
                            </Link>
                        </div>

                        <div className="grid grid-cols-3 gap-4 pt-2">
                            {stats.map((s) => (
                                <div key={s.label} className="rounded-md border p-3 text-center">
                                    <div className="text-xl sm:text-2xl font-bold">{s.value}</div>
                                    <div className="text-xs text-muted-foreground">{s.label}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="relative aspect-[4/3] lg:aspect-auto lg:min-h-[420px] rounded-xl overflow-hidden border bg-muted">
                        <Image
                            alt="Figma board overview"
                            src="/images/prototypes/landing-hero.png"
                            fill
                            sizes="(max-width: 1024px) 100vw, 50vw"
                            className="object-cover object-center"
                            onErrorCapture={(e) => {
                                // no-op fallback if image missing
                            }}
                        />
                    </div>
                </div>
            </section>

            {/* Features */}
            <section className="mt-10 sm:mt-16">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {features.map((f) => (
                        <div key={f.title} className="rounded-xl border p-6 bg-background">
                            <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-4">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" /></svg>
                            </div>
                            <h3 className="text-lg font-semibold">{f.title}</h3>
                            <p className="text-sm text-muted-foreground mt-2">{f.desc}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* Social proof */}
            <section className="mt-10 sm:mt-16 rounded-2xl border p-8 sm:p-12 bg-card">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-center">
                    <div className="lg:col-span-2">
                        <h2 className="text-2xl font-bold tracking-tight">Designed for fans, built for hosts</h2>
                        <p className="text-muted-foreground mt-3 max-w-2xl">
                            Landing flow emphasizes Vote → Share momentum as shown in the Figma board. Hosts
                            get clearer signals from community nominations and topic clustering.
                        </p>
                        <div className="mt-6 flex flex-wrap gap-3">
                            <span className="text-xs px-2 py-1 rounded-md border">Vote-Share-Vote</span>
                            <span className="text-xs px-2 py-1 rounded-md border">Topic tags</span>
                            <span className="text-xs px-2 py-1 rounded-md border">Comment context</span>
                            <span className="text-xs px-2 py-1 rounded-md border">Mobile-first</span>
                        </div>
                    </div>
                    <div className="relative aspect-[4/5] rounded-xl overflow-hidden border bg-muted">
                        <Image
                            alt="Mobile mocks"
                            src="/images/prototypes/landing-mobile.png"
                            fill
                            sizes="(max-width: 1024px) 100vw, 33vw"
                            className="object-cover"
                        />
                    </div>
                </div>
            </section>

            {/* CTA */}
            <section className="my-12 sm:my-20">
                <div className="rounded-2xl border p-8 sm:p-10 bg-gradient-to-b from-primary/10 to-transparent text-center">
                    <h3 className="text-2xl sm:text-3xl font-bold">Ready to shape a conversation?</h3>
                    <p className="text-muted-foreground mt-2">Nominate a guest or explore petitions already gaining momentum.</p>
                    <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
                        <Link href="/petitions" className="inline-flex justify-center items-center px-5 py-3 rounded-md bg-primary text-primary-foreground font-medium hover:opacity-90">
                            Browse Petitions
                        </Link>
                        <Link href="/start-petition" className="inline-flex justify-center items-center px-5 py-3 rounded-md border font-medium hover:bg-accent hover:text-accent-foreground">
                            Create One
                        </Link>
                    </div>
                </div>
            </section>
        </div>
    );
}



