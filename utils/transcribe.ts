const API_TOKEN = process.env.ASSEMBLY_API_TOKEN as string;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function transcribeAudio(audio_url: string) {
  console.info("Transcribing audio...");

  if (!API_TOKEN) {
    console.error("ASSEMBLY_API_TOKEN is not set");
    return Promise.reject("API token is missing");
  }

  const headers = {
    authorization: API_TOKEN,
    "content-type": "application/json",
  };

  try {
    const initialResponse = await fetch(
      "https://api.assemblyai.com/v2/transcript",
      {
        method: "POST",
        body: JSON.stringify({ audio_url, speaker_labels: true }),
        headers,
      }
    );

    const responseData = await initialResponse.json();

    return await pollTranscriptionStatus(responseData.id, headers);
  } catch (error) {
    console.error("Transcription error:", error);
    return Promise.reject(`Transcription failed: ${JSON.stringify(error)}`);
  }
}

async function pollTranscriptionStatus(
  transcriptId: string,
  headers: Record<string, string>
) {
  const maxAttempts = 100; // You can adjust the number of attempts
  let attempts = 0;

  while (attempts < maxAttempts) {
    try {
      const pollingResponse = await fetch(
        `https://api.assemblyai.com/v2/transcript/${transcriptId}`,
        { headers }
      );
      const transcriptionResult = await pollingResponse.json();

      console.log(`Polling attempt ${attempts + 1}: Status - ${transcriptionResult.status}`);

      if (transcriptionResult.status === "completed") {
        return transcriptionResult;
      } else if (transcriptionResult.status === "error") {
        return Promise.reject(
          `Transcription failed: ${transcriptionResult.error}`
        );
      } else {
        attempts++;
        await sleep(3000);
      }
    } catch (error) {
      console.error(`Polling error on attempt ${attempts + 1}:`, error);
      attempts++;
      await sleep(3000);
    }
  }

  return Promise.reject(
    "Transcription status check exceeded maximum attempts."
  );
}