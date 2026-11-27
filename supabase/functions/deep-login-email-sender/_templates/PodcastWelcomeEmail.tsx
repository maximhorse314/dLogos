import React from "react";
import {
	Body,
	Head,
	Html,
	Preview,
} from "@react-email/components";

// Declare JSX namespace if needed
declare global {
	namespace JSX {
		interface IntrinsicElements {
			[elemName: string]: any;
		}
	}
}

interface PodcastWelcomeEmailProps {
	firstName: string;
}

const PodcastWelcomeEmail: React.FC<PodcastWelcomeEmailProps> = ({
	firstName,
}: PodcastWelcomeEmailProps) => {
	const previewText = "You're in. Now let's shape the podcasts that shape culture.";

	return (
		<Html>
			<Head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<style>
					{`
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
          `}
				</style>
			</Head>
			<Preview>{previewText}</Preview>
			<Body style={main}>
				<table width="100%" border={0} cellSpacing={0} cellPadding={0} bgcolor="#f0f0f4">
					<tr>
						<td align="center" style={{ padding: "40px 0" }}>
							<table width="600" border={0} cellSpacing={0} cellPadding={0} bgcolor="#ffffff" style={{ borderRadius: "20px", boxShadow: "0 2px 10px rgba(0, 0, 0, 0.05)" }}>
								{/* Header */}
								<tr>
									<td align="center" style={{ padding: "40px 40px 20px 40px" }}>
										<div style={{ margin: "10px 0 0 0" }}>
											<img src="https://dlogos.xyz/dLogos_full_text_black.png" alt="dLogos" width="200" height="58" style={{ display: "block" }} />
										</div>
									</td>
								</tr>

								{/* Content */}
								<tr>
									<td style={{ padding: "20px 40px 30px 40px" }}>
										<p style={textStyle}>
											Hi {firstName},
										</p>

										<p style={{ ...textStyle, margin: "0 0 25px 0" }}>
											Welcome to dLogos! You just joined a community of listeners who believe podcasts shouldn't be one-way conversations.
										</p>

										<p style={textStyle}>
											On dLogos, fans don't just listen.<br />
											They shape what happens next:
										</p>

										<div style={{ ...textStyle, margin: "0 0 25px 0" }}>
											<ul style={{ padding: "0 0 0 20px", margin: "0" }}>
												<li style={{ margin: "0 0 10px 0" }}>Vote for guests to appear on your favorite podcasts</li>
												<li style={{ margin: "0 0 10px 0" }}>Vote for which podcasts your favorite thinkers should go on</li>
												<li style={{ margin: "0 0 10px 0" }}>Rally others to support the nomination</li>
												<li style={{ margin: "0 0 10px 0" }}>Jumpstart a cultural movement that turns timely conversations into reality</li>
											</ul>
										</div>

										<p style={textStyle}>
											Every vote adds weight. Every comment and share on social media is a signal.
										</p>

										<p style={{ ...textStyle, margin: "0 0 25px 0" }}>
											Together, we can open doors for the dialogues that deserve to happen — and make sure they're heard in the right rooms, at the right time.
										</p>

										<p style={textStyle}>
											Your next step?
										</p>

										<div style={{ textAlign: "center", margin: "30px 0" }}>
											<a
												href="https://dlogos.xyz/podcasts"
												style={{
													display: "inline-block",
													backgroundColor: "#8247e5",
													color: "#ffffff",
													fontFamily: "'Author', 'Inter', sans-serif",
													fontSize: "16px",
													fontWeight: "600",
													textDecoration: "none",
													padding: "12px 24px",
													borderRadius: "8px"
												}}
											>
												👉 Explore Live Nominations
											</a>
										</div>

										<p style={textStyle}>
											See who's in the running right now — and add your voice to bring the most important conversations to life.
										</p>

										<p style={textStyle}>
											Thanks for stepping in. You're not just a listener anymore…<br />
											You're becoming a champion of dialogue.
										</p>

										<p style={{ margin: "30px 0 0 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
											— The dLogos team
										</p>
									</td>
								</tr>
							</table>

							{/* Footer */}
							<table width="600" border={0} cellSpacing={0} cellPadding={0}>
								<tr>
									<td style={{ padding: "20px 0", fontSize: "14px", lineHeight: "18px", color: "#666666", textAlign: "center" }}>
										<p style={{ margin: "0" }}>
											dLogos Inc, {new Date().getFullYear()}. All rights reserved.
										</p>
									</td>
								</tr>
							</table>
						</td>
					</tr>
				</table>
			</Body>
		</Html>
	);
};

// Main style
const main = {
	margin: "0",
	padding: "0",
	fontFamily: "'Author', 'Inter', sans-serif",
	backgroundColor: "#f0f0f4",
	color: "#323232"
};

const textStyle = {
	margin: "0 0 20px 0",
	fontSize: "18px",
	lineHeight: "28px",
	color: "#333333",
	fontFamily: "'Author', 'Inter', sans-serif"
};

export default PodcastWelcomeEmail;
