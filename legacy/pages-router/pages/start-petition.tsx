import { useState, ChangeEvent, FormEvent } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";

type FormData = {
  name: string;
  email: string;
  speakers: string;
  facilitators: string;
  topic: string;
  why: string;
};

export default function StartPetition() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<FormData>({
    name: "",
    email: "",
    speakers: "",
    facilitators: "",
    topic: "",
    why: ""
  });

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/v2/submit-petition", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(formData)
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.message || data.error || "Something went wrong");
      }

      toast({
        title: "Success",
        description: "Petition submitted successfully! Our team will review and get back to you soon.",
        variant: "default",
        duration: 10000,
      });
      
      router.push("/petitions");
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : "Failed to submit petition";
      
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Head>
        <title>Start a Petition | dLogos</title>
      </Head>
      <div className="container mx-auto py-12 max-w-2xl">
        <h1 className="text-3xl font-bold mb-8 text-center">Start a Petition</h1>
        
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="name">Your Name <span className="text-red-500">*</span></Label>
            <Input
              id="name"
              name="name"
              value={formData.name}
              onChange={handleChange}
              required
              placeholder="Enter your full name"
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="email">Your Email <span className="text-red-500">*</span></Label>
            <Input
              id="email"
              name="email"
              type="email"
              value={formData.email}
              onChange={handleChange}
              required
              placeholder="email@example.com"
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="speakers">Proposed Speakers <span className="text-red-500">*</span></Label>
            <Input
              id="speakers"
              name="speakers"
              value={formData.speakers}
              onChange={handleChange}
              required
              placeholder="Names or Twitter handles, separated by commas"
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="facilitators">Proposed Facilitators</Label>
            <Input
              id="facilitators"
              name="facilitators"
              value={formData.facilitators}
              onChange={handleChange}
              placeholder="People who could moderate the conversation (optional)"
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="topic">Topic(s) <span className="text-red-500">*</span></Label>
            <Input
              id="topic"
              name="topic"
              value={formData.topic}
              onChange={handleChange}
              required
              placeholder="What would you like them to talk about?"
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="why">Why This Matters <span className="text-red-500">*</span></Label>
            <Textarea
              id="why"
              name="why"
              value={formData.why}
              onChange={handleChange}
              required
              placeholder="Explain why this conversation matters to you."
              rows={4}
            />
          </div>
          
          <Button 
            type="submit" 
            className="w-full" 
            disabled={isSubmitting}
            variant="default"
            size="lg"
          >
            {isSubmitting ? "Submitting..." : "Submit Petition"}
          </Button>
        </form>
      </div>
    </>
  );
} 