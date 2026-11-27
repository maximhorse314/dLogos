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

interface DeepLoginWelcomeEmailProps {
	firstName: string;
}

const DeepLoginWelcomeEmail: React.FC<DeepLoginWelcomeEmailProps> = ({
	firstName,
}: DeepLoginWelcomeEmailProps) => {
	const previewText = "Welcome to dLogos — Your Gateway to Meaningful Dialogue";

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
										<p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
											<strong>Hi {firstName}</strong> 👋,
										</p>

										<p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
											Welcome to <strong>dLogos</strong>! You’ve just joined a community devoted to thoughtful exchange, intellectual exploration, and cultural coordination-<em>at the very moment the world is ready for it.</em>
										</p>

										<p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
											In a news cycle that resets every hour, <strong>timing is everything</strong>. That's why dLogos lets fans, thinkers, and change-makers turn today’s sparks of curiosity into meaningful conversations while the cultural iron is hot.
										</p>

										<p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
											Whether you’re here to champion your favorite voices or ignite a fresh debate around a trending topic, you now have the tools to shape the zeitgeist and bring timely ideas to life.
										</p>

										<h3 style={{ margin: "30px 0 15px 0", color: "#000000", fontSize: "20px", fontWeight: "600", fontFamily: "'Author', 'Inter', sans-serif" }}>
											Ready to dive in?
										</h3>

										<ul style={{ padding: "0 0 0 20px", margin: "0 0 30px 0" }}>
											<li style={{ margin: "0 0 10px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
												<strong>Explore</strong> trending petitions <a href="https://dlogos.xyz">here</a> and discover what’s capturing our community’s imagination
											</li>
											<li style={{ margin: "0 0 10px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
												<strong>Find a petition that resonates—sign, comment, and share it</strong> to accelerate the conversation
											</li>
											<li style={{ margin: "0 0 10px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
												<strong>Nominate the voices and topics</strong> you believe the moment demands <a href="https://tally.so/r/mKkzBX">here</a>
											</li>
										</ul>

										<div style={{ textAlign: "center", margin: "30px 0" }}>
											<a href="https://dlogos.xyz" style={{
												display: "inline-block",
												backgroundColor: "#8247e5",
												color: "#ffffff",
												fontFamily: "'Author', 'Inter', sans-serif",
												fontSize: "16px",
												fontWeight: "600",
												textDecoration: "none",
												padding: "12px 24px",
												borderRadius: "8px",
											}}>
												Explore Live Petitions
											</a>
										</div>

										<p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
											In a world of fleeting hot takes, dLogos helps you capture urgency and channel it into meaningful dialogue.
										</p>

										<p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
											We’re at the beginning of an exciting journey, and your timely participation makes all the difference.
										</p>

										<p style={{ margin: "30px 0 0 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
											Let’s create conversations that matter,<br />
											—The dLogos Team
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

export default DeepLoginWelcomeEmail;
