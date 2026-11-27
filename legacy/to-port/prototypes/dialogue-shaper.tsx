import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Search,
  X,
  Check,
  ArrowRight,
  RotateCcw,
  Plus,
  Share2,
  Download,
  Copy,
  ChevronDown,
  Pencil,
  ThumbsUp
} from "lucide-react";
import {
  mockGuests,
  mockPodcasts,
  mockQuestions,
  mockPledges,
  mockBeneficiaries,
  type MockGuest,
  type MockPodcast,
  type MockBeneficiary
} from "@/data/mockDialogueShaperData";
import Image from "next/image";

export default function DialogueShaperPrototype() {
  const [currentStep, setCurrentStep] = useState(1);
  const [selectedGuest, setSelectedGuest] = useState<MockGuest | null>(null);
  const [selectedPodcast, setSelectedPodcast] = useState<MockPodcast | null>(null);
  const [showVoteSuccess, setShowVoteSuccess] = useState(false);
  const [pledgeAmount, setPledgeAmount] = useState(100);
  const [currency, setCurrency] = useState("USD");
  const [selectedBeneficiary, setSelectedBeneficiary] = useState<MockBeneficiary>(mockBeneficiaries[0]);
  const [sendNowPercent, setSendNowPercent] = useState(20);
  const [whenUploadedPercent, setWhenUploadedPercent] = useState(80);

  // Calculate dynamic amounts based on pledge
  const dLogosAmount = Math.round(pledgeAmount * 0.05); // 5% dLogos fee
  const remainingAmount = pledgeAmount - dLogosAmount;
  const guestAmount = Math.round(remainingAmount * 0.05); // 5% to guest
  const podcastAmount = Math.round(remainingAmount * 0.05); // 5% to podcast
  const beneficiaryAmount = remainingAmount - guestAmount - podcastAmount; // Rest to beneficiary

  // Handle percentage changes to ensure they add up to 100
  const handleSendNowPercentChange = (value: number) => {
    const clampedValue = Math.max(0, Math.min(100, value));
    setSendNowPercent(clampedValue);
    setWhenUploadedPercent(100 - clampedValue);
  };

  const handleWhenUploadedPercentChange = (value: number) => {
    const clampedValue = Math.max(0, Math.min(100, value));
    setWhenUploadedPercent(clampedValue);
    setSendNowPercent(100 - clampedValue);
  };
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showNewQuestionModal, setShowNewQuestionModal] = useState(false);
  const [questionSubmitted, setQuestionSubmitted] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string | null>(null);
  const [newQuestion, setNewQuestion] = useState("");
  const [mySubmittedQuestion, setMySubmittedQuestion] = useState<string | null>(null);
  const [whyDialogue, setWhyDialogue] = useState("");
  const [showWhyDialogueForm, setShowWhyDialogueForm] = useState(false);

  const [shareOptions, setShareOptions] = useState({
    nominees: true,
    voterNumber: false,
    pledged: true,
    question: false,
    comment: false
  });
  const [sharePlatform, setSharePlatform] = useState("twitter");
  const [shareStyle, setShareStyle] = useState("thoughtful");
  const [guestSearch, setGuestSearch] = useState("");
  const [podcastSearch, setPodcastSearch] = useState("");

  // Load submitted question from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem("mySubmittedQuestion");
    if (saved) {
      setMySubmittedQuestion(saved);
    }
  }, []);

  // Handle body scroll lock for overlay to prevent jitter
  useEffect(() => {
    if (showVoteSuccess) {
      const scrollY = window.scrollY;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.paddingRight = `${scrollbarWidth}px`;
      document.body.style.overflow = "hidden";

      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.paddingRight = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [showVoteSuccess]);

  const steps = [
    { number: 1, label: "Vote" },
    { number: 2, label: "Ask" },
    { number: 3, label: "Pledge" },
    { number: 4, label: "Champion" }
  ];

  const handleVoteAndContinue = () => {
    if (selectedGuest && selectedPodcast) {
      setShowVoteSuccess(true);
      setTimeout(() => {
        setShowVoteSuccess(false);
        setCurrentStep(2);
      }, 3000);
    }
  };

  const handleSurpriseMe = () => {
    const randomGuest = mockGuests[Math.floor(Math.random() * mockGuests.length)];
    const randomPodcast = mockPodcasts[Math.floor(Math.random() * mockPodcasts.length)];
    setSelectedGuest(randomGuest);
    setSelectedPodcast(randomPodcast);
  };

  const handlePledge = () => {
    setShowPaymentModal(true);
  };

  const handlePaymentMethodSelect = (method: string) => {
    setSelectedPaymentMethod(method);
    setShowPaymentModal(false);
    setShowEmailModal(true);
  };

  const handleEmailSubmit = () => {
    setShowEmailModal(false);
    setCurrentStep(4);
  };

  const handleRestart = () => {
    setCurrentStep(1);
    setSelectedGuest(null);
    setSelectedPodcast(null);
    setPledgeAmount(100);
    setNewQuestion("");
    setWhyDialogue("");
    setShowNewQuestionModal(false);
    setQuestionSubmitted(false);
    setShowWhyDialogueForm(false);
  };

  const handleQuestionSubmit = () => {
    if (newQuestion.trim()) {
      setQuestionSubmitted(true);
    }
  };

  const handleQuestionDone = () => {
    // Save question to localStorage
    if (newQuestion.trim()) {
      localStorage.setItem("mySubmittedQuestion", newQuestion);
      setMySubmittedQuestion(newQuestion);
    }
    setShowNewQuestionModal(false);
    setQuestionSubmitted(false);
    setNewQuestion(""); // Clear the input for next time
  };

  const handleQuestionEdit = () => {
    setQuestionSubmitted(false);
  };

  const filteredGuests = mockGuests.filter(guest =>
    guest.name.toLowerCase().includes(guestSearch.toLowerCase()) ||
    guest.role.toLowerCase().includes(guestSearch.toLowerCase())
  );

  const filteredPodcasts = mockPodcasts.filter(podcast =>
    podcast.name.toLowerCase().includes(podcastSearch.toLowerCase())
  );

  const generateSharePreview = () => {
    let preview = "";
    if (shareOptions.nominees && selectedGuest && selectedPodcast) {
      preview += `I just voted for ${selectedGuest.name} on ${selectedPodcast.name}!\n\n`;
    }
    if (shareOptions.voterNumber) {
      preview += "I'm voter #43!\n\n";
    }
    if (shareOptions.pledged) {
      preview += `I pledged $${pledgeAmount} to make this dialogue happen.\n\n`;
    }
    if (shareOptions.question && newQuestion) {
      preview += `My question: "${newQuestion}"\n\n`;
    }
    if (shareOptions.comment && whyDialogue) {
      preview += `Why I want this: ${whyDialogue}\n\n`;
    }
    preview += "Join me in shaping the dialogue! 🎙️";
    return preview;
  };

  return (
    <div className="min-h-screen bg-background mt-10">
      {/* Header */}
      <div className="border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h1 className="text-4xl font-bold text-foreground">
                  {currentStep === 5 ? "Congratulations!" : "Shape the next epic dialogue"}
                </h1>
              </div>
              <p className="text-muted-foreground text-lg">
                {currentStep === 5 
                  ? "You've shaped the first dialogue!" 
                  : "Bring to life the podcast episodes that need to happen"}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Step Indicator */}
        <div className="relative flex items-center justify-center mb-8">
          <div className="flex items-center">
            {steps.map((step, index) => (
              <React.Fragment key={step.number}>
                <div className="flex items-center">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      step.number === currentStep
                        ? "bg-purple-600 text-white"
                        : step.number < currentStep
                        ? "bg-black text-white"
                        : "bg-gray-300 text-gray-600"
                    }`}
                  >
                    {step.number < currentStep ? <Check className="w-5 h-5" /> : step.number}
                  </div>
                  <span className="ml-2 text-sm font-medium text-gray-700 dark:text-gray-300">
                    {step.label}
                  </span>
                </div>
                {index < steps.length - 1 && (
                  <div className={`w-16 h-0.5 mx-4 ${step.number < currentStep ? "bg-black" : "bg-gray-300"}`} />
                )}
              </React.Fragment>
            ))}
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRestart}
            className="absolute right-0"
          >
            <RotateCcw className="w-4 h-4 mr-2" />
            RESTART
          </Button>
        </div>

        {/* Step Content */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-8 mb-8">
          {/* Step 1: Vote */}
          {currentStep === 1 && (
            <div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                {/* Dream Guest */}
                <div>
                  <div className="mb-4">
                    <h2 className="text-xl font-semibold mb-2">Select a guest</h2>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
                      Who would you love to hear from?
                    </p>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                      <Input
                        placeholder="Find speakers by name (Sam Altman) or X handle (@sama)"
                        className="pl-10"
                        value={guestSearch}
                        onChange={(e) => setGuestSearch(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Large Selected Guest Card or Grid */}
                  {selectedGuest ? (
                    <Card className="mb-6 relative border-2 border-purple-600 min-h-[500px]">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="absolute top-3 right-3 z-10 h-8 w-8 rounded-full bg-white/80 hover:bg-white"
                        onClick={() => setSelectedGuest(null)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                      
                      <CardContent className="p-8 text-center flex flex-col items-center justify-center min-h-[500px]">
                        <div className="relative w-48 h-48 mx-auto mb-6">
                          <Image
                            src={selectedGuest.image}
                            alt={selectedGuest.name}
                            fill
                            className="rounded-full object-cover"
                          />
                        </div>
                        <h3 className="text-2xl font-bold mb-2">{selectedGuest.name}</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{selectedGuest.role}</p>
                        <p className="text-sm text-gray-700 dark:text-gray-300 mb-4 max-w-sm mx-auto">
                          {selectedGuest.bio}
                        </p>
                        <Badge variant="secondary" className="text-sm">
                          {selectedGuest.votes.toLocaleString()} Votes
                        </Badge>
                      </CardContent>
                    </Card>
                  ) : (
                    <>
                      <div className="grid grid-cols-4 gap-4">
                        {filteredGuests.slice(0, 8).map((guest) => (
                          <Card
                            key={guest.id}
                            className="cursor-pointer transition-all hover:shadow-lg"
                            onClick={() => setSelectedGuest(guest)}
                          >
                            <CardContent className="p-4">
                              <div className="relative w-full aspect-square mb-3">
                                <Image
                                  src={guest.image}
                                  alt={guest.name}
                                  fill
                                  className="rounded-full object-cover"
                                />
                              </div>
                              <h3 className="font-semibold text-sm mb-1 text-center">{guest.name}</h3>
                              <p className="text-xs text-gray-600 dark:text-gray-400 text-center">{guest.role}</p>
                            </CardContent>
                          </Card>
                        ))}
                      </div>

                      <div className="flex justify-center mt-6">
                        <Button variant="outline" onClick={() => {
                          const randomGuest = mockGuests[Math.floor(Math.random() * mockGuests.length)];
                          setSelectedGuest(randomGuest);
                        }}>
                          SURPRISE ME
                        </Button>
                      </div>
                    </>
                  )}
                </div>

                {/* Perfect Podcast */}
                <div>
                  <div className="mb-4">
                    <h2 className="text-xl font-semibold mb-2">Select a podcast</h2>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
                      Which show would be ideal?
                    </p>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                      <Input
                        placeholder="SEARCH"
                        className="pl-10 pr-32"
                        value={podcastSearch}
                        onChange={(e) => setPodcastSearch(e.target.value)}
                      />
                      <Button variant="ghost" size="sm" className="absolute right-2 top-1/2 transform -translate-y-1/2 text-xs">
                        By Category <ChevronDown className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>

                  {/* Large Selected Podcast Card or Grid */}
                  {selectedPodcast ? (
                    <Card className="mb-6 relative border-2 border-purple-600 min-h-[500px]">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="absolute top-3 right-3 z-10 h-8 w-8 rounded-full bg-white/80 hover:bg-white"
                        onClick={() => setSelectedPodcast(null)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                      <CardContent className="p-8 text-center flex flex-col items-center justify-center min-h-[500px]">
                        <div className="relative w-48 h-48 mx-auto mb-6">
                          <Image
                            src={selectedPodcast.image}
                            alt={selectedPodcast.name}
                            fill
                            className="rounded-lg object-cover"
                          />
                        </div>
                        <h3 className="text-2xl font-bold mb-4">{selectedPodcast.name}</h3>
                        <p className="text-sm text-gray-700 dark:text-gray-300 max-w-sm mx-auto">
                          {selectedPodcast.description}
                        </p>
                      </CardContent>
                    </Card>
                  ) : (
                    <>
                      <div className="grid grid-cols-4 gap-4">
                        {filteredPodcasts.slice(0, 8).map((podcast) => (
                          <Card
                            key={podcast.id}
                            className="cursor-pointer transition-all hover:shadow-lg"
                            onClick={() => setSelectedPodcast(podcast)}
                          >
                            <CardContent className="p-4">
                              <div className="relative w-full aspect-square mb-3">
                                <Image
                                  src={podcast.image}
                                  alt={podcast.name}
                                  fill
                                  className="rounded-lg object-cover"
                                />
                              </div>
                              <h3 className="font-semibold text-sm text-center line-clamp-2">{podcast.name}</h3>
                            </CardContent>
                          </Card>
                        ))}
                      </div>

                      <div className="flex justify-center mt-6">
                        <Button variant="outline" onClick={() => {
                          const randomPodcast = mockPodcasts[Math.floor(Math.random() * mockPodcasts.length)];
                          setSelectedPodcast(randomPodcast);
                        }}>
                          SURPRISE ME
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-4">
                <Button
                  onClick={handleVoteAndContinue}
                  disabled={!selectedGuest || !selectedPodcast}
                  className="bg-purple-600 hover:bg-purple-700 text-white px-8"
                >
                  <span className="bg-white/20 text-white rounded-full w-6 h-6 flex items-center justify-center mr-2 text-sm font-bold">
                    2
                  </span>
                  VOTE & CONTINUE
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </div>
            </div>
          )}

          {/* Step 2: Ask */}
          {currentStep === 2 && (
            <div>
              {showNewQuestionModal ? (
                /* New Question Form - Replaces entire card content */
                <div className="relative min-h-[600px]">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute top-0 right-0 h-8 w-8"
                    onClick={() => {
                      setShowNewQuestionModal(false);
                      setQuestionSubmitted(false);
                    }}
                  >
                    <X className="h-5 w-5" />
                  </Button>

                  {/* Guest and Podcast Header - Top Left */}
                  <div className="flex items-center gap-4 mb-12">
                    {selectedGuest && (
                      <div className="relative w-16 h-16 rounded-full flex-shrink-0 overflow-hidden">
                        <Image
                          src={selectedGuest.image}
                          alt={selectedGuest.name}
                          fill
                          className="object-cover"
                        />
                      </div>
                    )}
                    <ArrowRight className="w-6 h-6 text-gray-400" />
                    {selectedPodcast && (
                      <div className="relative w-16 h-16 rounded-lg flex-shrink-0 overflow-hidden">
                        <Image
                          src={selectedPodcast.image}
                          alt={selectedPodcast.name}
                          fill
                          className="object-cover"
                        />
                      </div>
                    )}
                  </div>

                  {questionSubmitted ? (
                    /* Question Submitted View */
                    <div className="flex flex-col items-center justify-center" style={{ minHeight: "450px" }}>
                      <div className="w-full max-w-3xl text-center space-y-8">
                        <div className="relative">
                          <h2 className="text-3xl font-normal text-gray-900 dark:text-gray-100 px-12">
                            {newQuestion}
                          </h2>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="absolute -top-2 -right-2 h-10 w-10"
                            onClick={handleQuestionEdit}
                          >
                            <Pencil className="h-5 w-5 text-gray-500" />
                          </Button>
                        </div>
                        
                        <div className="flex items-center justify-center gap-2 text-sm text-gray-600">
                          <span>+1</span>
                          <span>—</span>
                          <span>question boosted</span>
                        </div>

                        <div className="flex justify-center pt-4">
                          <Button 
                            onClick={handleQuestionDone}
                            className="bg-white hover:bg-gray-50 text-gray-900 border border-gray-300 px-16 py-6 text-lg rounded-full"
                          >
                            DONE
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Question Input View */
                    <div className="flex flex-col items-center justify-center" style={{ minHeight: "450px" }}>
                      <div className="w-full max-w-2xl space-y-8">
                        <Input
                          placeholder="Type your question here...."
                          value={newQuestion}
                          onChange={(e) => setNewQuestion(e.target.value)}
                          className="text-center text-lg h-14 border-0 border-b border-gray-300 rounded-none focus-visible:ring-0 focus-visible:border-gray-500 px-8"
                        />
                        
                        <div className="flex justify-center">
                          <Button 
                            onClick={handleQuestionSubmit}
                            disabled={!newQuestion.trim()}
                            className="bg-gray-800 hover:bg-gray-900 text-white px-12"
                          >
                            SUBMIT
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Normal Ask Step Content */
                <div>
                  {/* Guest and Podcast Header */}
                  <div className="flex items-center gap-4 mb-8">
                    {selectedGuest && (
                      <div className="relative w-16 h-16 rounded-full flex-shrink-0 overflow-hidden">
                        <Image
                          src={selectedGuest.image}
                          alt={selectedGuest.name}
                          fill
                          className="object-cover"
                        />
                      </div>
                    )}
                    <ArrowRight className="w-6 h-6 text-gray-400" />
                    {selectedPodcast && (
                      <div className="relative w-16 h-16 rounded-lg flex-shrink-0 overflow-hidden">
                        <Image
                          src={selectedPodcast.image}
                          alt={selectedPodcast.name}
                          fill
                          className="object-cover"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div>
                  <h2 className="text-xl font-semibold mb-4">Top questions from fans</h2>
                <div className="space-y-3 mb-6">
                  {mockQuestions.map((q) => (
                    <Card key={q.id} className="hover:shadow-md transition-shadow">
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
                              <Badge variant="secondary" className="text-xs">
                                <span className="mr-1">👤</span>
                                {q.vote_count.toLocaleString()}
                              </Badge>
                            </div>
                            <p className="font-medium mb-2">{q.question}</p>
                            <p className="text-sm text-gray-600">
                              {q.user} {q.amount > 0 ? `${q.amount} USD pledged` : ""}
                            </p>
                          </div>
                          <Button variant="outline" size="sm">
                            BOOST
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                {/* My Question Section */}
                {mySubmittedQuestion && (
                  <div className="mb-6">
                    <h2 className="text-xl font-semibold mb-4">My Question</h2>
                    <Card className="hover:shadow-md transition-shadow">
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
                              <Badge variant="secondary" className="text-xs">
                                <span className="mr-1">👤</span>
                                345.6K
                              </Badge>
                            </div>
                            <p className="font-medium mb-2">{mySubmittedQuestion}</p>
                            <p className="text-sm text-gray-600">
                              @mustermann
                            </p>
                          </div>
                          <Button variant="outline" size="sm">
                            BOOST
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                <div className="space-y-4">
                  <button
                    onClick={() => setShowNewQuestionModal(true)}
                    className="flex items-center text-purple-600 hover:text-purple-700 font-medium"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Ask a new question to selected nominees
                  </button>

                  {/* <button
                    onClick={() => setShowWhyDialogueForm(!showWhyDialogueForm)}
                    className="flex items-center text-purple-600 hover:text-purple-700 font-medium"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Why do you want to see this dialogue?
                  </button> */}
{/* 
                  {showWhyDialogueForm && (
                    <Card>
                      <CardContent className="p-4">
                        <Textarea
                          placeholder="Share your thoughts..."
                          value={whyDialogue}
                          onChange={(e) => setWhyDialogue(e.target.value)}
                          className="min-h-[100px]"
                        />
                      </CardContent>
                    </Card>
                  )} */}
                </div>
              </div>

              <div>
                <h2 className="text-xl font-semibold mb-4">Why do you want to see this dialogue?</h2>
                <Card>
                  <CardContent className="p-6">
                    <Textarea
                      placeholder=""
                      className="min-h-[300px] mb-4"
                      value={whyDialogue}
                      onChange={(e) => setWhyDialogue(e.target.value)}
                    />
                    <Button size="sm">SUBMIT</Button>
                  </CardContent>
                </Card>
              </div>

                    <div className="lg:col-span-2 flex justify-end">
                      <Button
                        onClick={() => setCurrentStep(3)}
                        className="bg-purple-600 hover:bg-purple-700 text-white px-8"
                      >
                        CONTINUE
                        <ArrowRight className="w-4 h-4 ml-2" />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 3: Pledge */}
          {currentStep === 3 && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-6">
                {/* Guest and Podcast Header - Top Left */}
                <div className="flex items-center gap-4">
                  {selectedGuest && (
                    <div className="relative w-16 h-16 rounded-full flex-shrink-0 overflow-hidden">
                      <Image
                        src={selectedGuest.image}
                        alt={selectedGuest.name}
                        fill
                        className="object-cover"
                      />
                    </div>
                  )}
                  <ArrowRight className="w-6 h-6 text-gray-400" />
                  {selectedPodcast && (
                    <div className="relative w-16 h-16 rounded-lg flex-shrink-0 overflow-hidden">
                      <Image
                        src={selectedPodcast.image}
                        alt={selectedPodcast.name}
                        fill
                        className="object-cover"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <h2 className="text-2xl font-bold mb-6">Chip in and move this dialogue forward!</h2>
                  
                  <div className="mb-6">
                    <Label className="text-sm font-medium mb-2 block">PLEDGE AMOUNT</Label>
                    <div className="flex items-center gap-4">
                      <div className="flex-1 relative">
                        <span className="absolute left-4 top-1/2 transform -translate-y-1/2 text-3xl font-bold">$</span>
                        <Input
                          type="number"
                          value={pledgeAmount}
                          onChange={(e) => setPledgeAmount(Number(e.target.value))}
                          className="pl-12 text-3xl font-bold h-16"
                        />
                      </div>
                      <Select value={currency} onValueChange={setCurrency}>
                        <SelectTrigger className="w-32 h-16">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="USD">USD</SelectItem>
                          <SelectItem value="EUR">EUR</SelectItem>
                          <SelectItem value="GBP">GBP</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Recipients Section */}
                  <div className="mb-6">
                    <Label className="text-sm font-medium mb-3 block">RECIPIENTS</Label>
                    <div className="p-6 bg-gray-100 dark:bg-gray-800 rounded-2xl">
                      <div className="flex items-start justify-between mb-3">
                        <h3 className="font-semibold text-base">Beneficiary</h3>
                        <button className="w-6 h-6 rounded-full bg-gray-900 dark:bg-gray-700 flex items-center justify-center flex-shrink-0">
                          <span className="text-white text-xs">ℹ️</span>
                        </button>
                      </div>
                      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                        Your pledge primary supports the designated beneficiary organizations making real-world impact
                      </p>
                      
                      {/* Selected Beneficiary Card */}
                      <div className="mb-4 p-4 bg-white dark:bg-gray-700 rounded-xl border-2 border-gray-200 dark:border-gray-600">
                        <div className="flex items-center gap-4">
                          <div className="relative w-16 h-16 flex-shrink-0 rounded-lg overflow-hidden">
                            <Image
                              src={selectedBeneficiary.image}
                              alt={selectedBeneficiary.name}
                              fill
                              className="object-cover"
                            />
                          </div>
                          <div className="flex-1">
                            <h4 className="text-xl font-bold mb-1">{selectedBeneficiary.name}</h4>
                            <p className="text-sm text-gray-600 dark:text-gray-400">{selectedBeneficiary.description}</p>
                          </div>
                          <div className="flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-gray-800 rounded-full flex-shrink-0">
                            <span className="text-xl font-bold">{beneficiaryAmount}</span>
                            <span className="text-lg text-gray-600 dark:text-gray-400">$</span>
                          </div>
                        </div>
                      </div>

                      {/* Search and Select */}
                      <div className="flex items-center gap-3">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="w-10 h-10 rounded-full bg-white dark:bg-gray-600 flex-shrink-0 hover:bg-gray-50 dark:hover:bg-gray-500"
                        >
                          <Search className="w-5 h-5 text-gray-600 dark:text-gray-300" />
                        </Button>
                        
                        <Select
                          value={selectedBeneficiary.id}
                          onValueChange={(value) => {
                            const beneficiary = mockBeneficiaries.find(b => b.id === value);
                            if (beneficiary) setSelectedBeneficiary(beneficiary);
                          }}
                        >
                          <SelectTrigger className="flex-1 h-auto border-0 bg-white dark:bg-gray-600 rounded-full px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-500">
                            <div className="flex items-center gap-2 w-full">
                              <span className="text-sm font-medium">{selectedBeneficiary.name}</span>
                              <X className="w-4 h-4 ml-auto text-gray-500 dark:text-gray-400" />
                            </div>
                          </SelectTrigger>
                          <SelectContent>
                            {mockBeneficiaries.map((beneficiary) => (
                              <SelectItem key={beneficiary.id} value={beneficiary.id}>
                                <div className="flex items-center gap-3 py-1">
                                  <div className="relative w-8 h-8 flex-shrink-0 rounded overflow-hidden">
                                    <Image
                                      src={beneficiary.image}
                                      alt={beneficiary.name}
                                      fill
                                      className="object-cover"
                                    />
                                  </div>
                                  <div className="flex-1">
                                    <div className="font-medium text-sm">{beneficiary.name}</div>
                                    <div className="text-xs text-gray-500">{beneficiary.description}</div>
                                  </div>
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>

                  {/* Customize Fund Distribution */}
                  <div className="mb-6">
                    <Label className="text-sm font-medium mb-3 block">CUSTOMIZE FUND DISTRIBUTION</Label>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {/* Guest */}
                      {selectedGuest && (
                        <div className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-full">
                          <div className="relative w-6 h-6 flex-shrink-0 rounded-full overflow-hidden">
                            <Image
                              src={selectedGuest.image}
                              alt={selectedGuest.name}
                              fill
                              className="object-cover"
                            />
                          </div>
                          <span className="text-sm font-medium">{selectedGuest.name}</span>
                          <span className="text-sm text-gray-600 dark:text-gray-400">{guestAmount}</span>
                          <span className="text-sm text-gray-600 dark:text-gray-400">$</span>
                        </div>
                      )}

                      {/* Podcast */}
                      {selectedPodcast && (
                        <div className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-full">
                          <div className="relative w-6 h-6 flex-shrink-0 rounded overflow-hidden">
                            <Image
                              src={selectedPodcast.image}
                              alt={selectedPodcast.name}
                              fill
                              className="object-cover"
                            />
                          </div>
                          <span className="text-sm font-medium">{selectedPodcast.name}</span>
                          <span className="text-sm text-gray-600 dark:text-gray-400">{podcastAmount}</span>
                          <span className="text-sm text-gray-600 dark:text-gray-400">$</span>
                        </div>
                      )}

                      {/* dLogos */}
                      <div className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-full">
                        <div className="relative w-6 h-6 flex-shrink-0">
                          <Image
                            src="/dLogos_logo.svg"
                            alt="dLogos"
                            fill
                            className="object-contain"
                          />
                        </div>
                        <span className="text-sm font-medium">dLogos</span>
                        <span className="text-sm text-gray-600 dark:text-gray-400">{dLogosAmount}</span>
                        <span className="text-sm text-gray-600 dark:text-gray-400">$</span>
                      </div>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-500">*5% dLogos Fees</p>
                  </div>

                  {/* Distribution Timing */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-6 rounded-2xl bg-gray-100 dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-700">
                      <Label htmlFor="send_now" className="font-semibold text-base block mb-4">
                        Send Now
                      </Label>
                      <div className="flex items-center gap-2">
                        <Input
                          id="send_now"
                          type="number"
                          value={sendNowPercent}
                          onChange={(e) => handleSendNowPercentChange(Number(e.target.value))}
                          className="w-20 h-10 text-center text-lg font-semibold bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600"
                          min={0}
                          max={100}
                        />
                        <span className="text-lg font-medium">%</span>
                      </div>
                    </div>
                    
                    <div className="p-6 rounded-2xl bg-gray-100 dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-700">
                      <Label htmlFor="when_uploaded" className="font-semibold text-base block mb-4">
                        When Episode updated
                      </Label>
                      <div className="flex items-center gap-2">
                        <Input
                          id="when_uploaded"
                          type="number"
                          value={whenUploadedPercent}
                          onChange={(e) => handleWhenUploadedPercentChange(Number(e.target.value))}
                          className="w-20 h-10 text-center text-lg font-semibold bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600"
                          min={0}
                          max={100}
                        />
                        <span className="text-lg font-medium">%</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-4">
                  <Button
                    onClick={handlePledge}
                    className="bg-black hover:bg-gray-800 text-white px-8"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    PLEDGE
                  </Button>
                  <Button variant="outline" className="px-8">
                    SAVE AND PLEDGE LATER
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </div>
              </div>

              {/* Recent Pledges Sidebar */}
              <div>
                <Card>
                  <CardHeader>
                    <CardTitle>Recent Pledges</CardTitle>
                    <p className="text-sm text-gray-600">127 people pledged</p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {mockPledges.map((pledge) => (
                      <div key={pledge.id} className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <Avatar className="w-8 h-8">
                            <AvatarImage src={`/faces/fans_${pledge.id}.png`} />
                            <AvatarFallback>{pledge.user[0]}</AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="font-medium text-sm">{pledge.user}</p>
                            <p className="text-xs text-gray-600">Pledged ${pledge.amount}</p>
                          </div>
                        </div>
                        <span className="text-xs text-gray-500">{pledge.time}</span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* Step 4: Champion/Share */}
          {currentStep === 4 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div>
                <h2 className="text-xl font-semibold mb-4">
                  Select the details you&apos;d like to display in your shared post
                </h2>
                
                <div className="grid grid-cols-2 gap-4 mb-6">
                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">Nominees</span>
                        <Checkbox
                          checked={shareOptions.nominees}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, nominees: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium">
                        {selectedGuest?.name} x {selectedPodcast?.name}
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">Total Nominees for the Daily</span>
                        <Checkbox
                          checked={shareOptions.voterNumber}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, voterNumber: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium">32</p>
                    </CardContent>
                  </Card>

                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">My Voter #</span>
                        <Checkbox
                          checked={shareOptions.voterNumber}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, voterNumber: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium">#43</p>
                    </CardContent>
                  </Card>

                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">Total Votes for Sam Altman</span>
                        <Checkbox
                          checked={shareOptions.voterNumber}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, voterNumber: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium">234</p>
                    </CardContent>
                  </Card>

                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">Pledged</span>
                        <Checkbox
                          checked={shareOptions.pledged}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, pledged: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium">${pledgeAmount}</p>
                    </CardContent>
                  </Card>

                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">Total Pledged for Sam Altman</span>
                        <Checkbox
                          checked={shareOptions.pledged}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, pledged: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium">$1000</p>
                    </CardContent>
                  </Card>

                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">My question</span>
                        <Checkbox
                          checked={shareOptions.question}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, question: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium line-clamp-2">
                        {newQuestion || "'Lorem input ... \""}
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">Total questions</span>
                        <Checkbox
                          checked={shareOptions.question}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, question: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium">32</p>
                    </CardContent>
                  </Card>

                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">My comment</span>
                        <Checkbox
                          checked={shareOptions.comment}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, comment: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium line-clamp-2">
                        {whyDialogue || "'Lorem input ... \""}
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">Total comments</span>
                        <Checkbox
                          checked={shareOptions.comment}
                          onCheckedChange={(checked) =>
                            setShareOptions({ ...shareOptions, comment: checked as boolean })
                          }
                        />
                      </div>
                      <p className="text-xs font-medium">32</p>
                    </CardContent>
                  </Card>
                </div>
              </div>

              <div>
                <div className="space-y-4 mb-6">
                  <div>
                    <Label className="text-sm mb-2 block">Share on</Label>
                    <Select value={sharePlatform} onValueChange={setSharePlatform}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="twitter">X / TWITTER</SelectItem>
                        <SelectItem value="facebook">Facebook</SelectItem>
                        <SelectItem value="linkedin">LinkedIn</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-sm mb-2 block">Select Your Sharing Style</Label>
                    <Select value={shareStyle} onValueChange={setShareStyle}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="thoughtful">THOUGHTFUL</SelectItem>
                        <SelectItem value="excited">EXCITED</SelectItem>
                        <SelectItem value="professional">PROFESSIONAL</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex items-center justify-between mb-4">
                  <Label className="text-sm font-medium">Preview</Label>
                </div>
                <Card className="mb-4">
                  <CardContent className="p-6">
                    <div className="whitespace-pre-wrap text-sm mb-4">
                      {generateSharePreview()}
                    </div>
                    {/* Rich Image Preview */}
                    <div className="relative w-full h-64 rounded-lg overflow-hidden">
                      <Image
                        src="/seo_head.png"
                        alt="Share preview"
                        fill
                        className="object-cover"
                      />
                    </div>
                  </CardContent>
                </Card>
                <div className="flex gap-2 justify-end mb-4">
                  <Button variant="outline" size="sm">
                    <Download className="w-4 h-4" />
                  </Button>
                  <Button variant="outline" size="sm">
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
                <div className="flex gap-4">
                  <Button 
                    variant="outline" 
                    className="flex-1"
                    onClick={() => setCurrentStep(5)}
                  >
                    SKIP
                  </Button>
                  <Button 
                    className="bg-black hover:bg-gray-800 text-white flex-1"
                    onClick={() => setCurrentStep(5)}
                  >
                    SHARE
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Step 5: Congratulations/Final */}
          {currentStep === 5 && (
            <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-8">
              {/* Main content area */}
              <Card className="bg-white">
                <CardContent className="p-12 flex flex-col items-center justify-center min-h-[600px]">
                  <h1 className="text-4xl font-bold mb-8 text-center">
                    Congratulations! You&apos;ve shaped<br />the dialogue!
                  </h1>
                  
                  {/* Avatars with arrow */}
                  <div className="flex items-center justify-center gap-8 mb-12">
                    {selectedGuest && (
                      <div className="relative w-24 h-24 rounded-full overflow-hidden bg-gray-200">
                        <Image 
                          src={selectedGuest.image} 
                          alt={selectedGuest.name} 
                          fill 
                          className="object-cover" 
                        />
                      </div>
                    )}
                    <ArrowRight className="w-8 h-8 text-gray-400" />
                    {selectedPodcast && (
                      <div className="relative w-24 h-24 rounded-lg overflow-hidden bg-gray-200">
                        <Image 
                          src={selectedPodcast.image} 
                          alt={selectedPodcast.name} 
                          fill 
                          className="object-cover" 
                        />
                      </div>
                    )}
                  </div>

                  {/* Action buttons */}
                  <div className="space-y-4 w-full max-w-md">
                    <Button 
                      className="w-full bg-black hover:bg-gray-800 text-white h-12 text-sm font-semibold"
                      onClick={() => {
                        setCurrentStep(1);
                        setSelectedGuest(null);
                        setSelectedPodcast(null);
                        setShowVoteSuccess(false);
                        setPledgeAmount(100);
                        setNewQuestion("");
                        setWhyDialogue("");
                      }}
                    >
                      SHAPE A NEW DIALOGUE
                    </Button>
                    <button 
                      className="w-full text-sm text-gray-600 hover:text-black transition-colors"
                      onClick={() => window.location.href = "/dashboard"}
                    >
                      GO TO YOUR DASHBOARD
                    </button>
                  </div>
                </CardContent>
              </Card>

              {/* Right panel - Recommendations */}
              <div>
                <h3 className="text-lg font-semibold mb-4">You may be interested in</h3>
                <div className="space-y-4">
                  {/* Recommendation Card 1 */}
                  <Card className="hover:shadow-md transition-shadow cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex-1">
                          <p className="text-sm font-medium">Dr. Rhonda Patrick</p>
                          <p className="text-xs text-gray-500">on The Daily</p>
                        </div>
                        <ArrowRight className="w-5 h-5 text-gray-400" />
                      </div>
                      <div className="flex items-center gap-2 mb-3">
                        <div className="relative w-12 h-12 rounded-full overflow-hidden bg-gray-200">
                          <Image 
                            src={mockGuests[0].image} 
                            alt="Dr. Rhonda Patrick" 
                            fill 
                            className="object-cover" 
                          />
                        </div>
                        <ArrowRight className="w-4 h-4 text-gray-300" />
                        <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-gray-200">
                          <Image 
                            src={mockPodcasts[0].image} 
                            alt="The Daily" 
                            fill 
                            className="object-cover" 
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gray-600">1,356 Votes</span>
                        <span className="font-semibold">$300 pledged</span>
                      </div>
                      <Button variant="outline" size="sm" className="w-full mt-3">
                        Vote Now
                      </Button>
                    </CardContent>
                  </Card>

                  {/* Recommendation Card 2 */}
                  <Card className="hover:shadow-md transition-shadow cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex-1">
                          <p className="text-sm font-medium">David Sinclair</p>
                          <p className="text-xs text-gray-500">on Crime Junkie</p>
                        </div>
                        <ArrowRight className="w-5 h-5 text-gray-400" />
                      </div>
                      <div className="flex items-center gap-2 mb-3">
                        <div className="relative w-12 h-12 rounded-full overflow-hidden bg-gray-200">
                          <Image 
                            src={mockGuests[1].image} 
                            alt="David Sinclair" 
                            fill 
                            className="object-cover" 
                          />
                        </div>
                        <ArrowRight className="w-4 h-4 text-gray-300" />
                        <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-gray-200">
                          <Image 
                            src={mockPodcasts[1].image} 
                            alt="Crime Junkie" 
                            fill 
                            className="object-cover" 
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gray-600">1,456 Votes</span>
                        <span className="font-semibold">$560 pledged</span>
                      </div>
                      <Button variant="outline" size="sm" className="w-full mt-3">
                        Vote Now
                      </Button>
                    </CardContent>
                  </Card>

                  {/* Recommendation Card 3 */}
                  <Card className="hover:shadow-md transition-shadow cursor-pointer">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex-1">
                          <p className="text-sm font-medium">Sam Altman</p>
                          <p className="text-xs text-gray-500">on The Daily</p>
                        </div>
                        <ArrowRight className="w-5 h-5 text-gray-400" />
                      </div>
                      <div className="flex items-center gap-2 mb-3">
                        <div className="relative w-12 h-12 rounded-full overflow-hidden bg-gray-200">
                          <Image 
                            src={mockGuests[2].image} 
                            alt="Sam Altman" 
                            fill 
                            className="object-cover" 
                          />
                        </div>
                        <ArrowRight className="w-4 h-4 text-gray-300" />
                        <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-gray-200">
                          <Image 
                            src={mockPodcasts[0].image} 
                            alt="The Daily" 
                            fill 
                            className="object-cover" 
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gray-600">1,455 Votes</span>
                        <span className="font-semibold">$2,300 pledged</span>
                      </div>
                      <Button variant="outline" size="sm" className="w-full mt-3">
                        Vote Now
                      </Button>
                    </CardContent>
                  </Card>

                  {/* See All link */}
                  <button className="text-sm font-medium flex items-center gap-1 hover:underline ml-auto">
                    SEE ALL
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Vote Success Modal */}
      {/* Vote Success Overlay */}
      <div 
        className={`fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm transition-all duration-300 ease-out ${
          showVoteSuccess 
            ? "opacity-100 pointer-events-auto" 
            : "opacity-0 pointer-events-none"
        }`}
      >
        <div className={`text-center space-y-8 transform transition-all duration-700 ease-out ${
          showVoteSuccess
            ? "scale-100 opacity-100"
            : "scale-95 opacity-0"
        }`}>
          <div className="relative space-y-4">
            <div className="absolute inset-0 bg-white/10 blur-3xl" />
            <h1 className="relative text-6xl md:text-8xl font-black text-white tracking-tight">
              THANK YOU
            </h1>
            <h1 className="relative text-6xl md:text-8xl font-black text-white tracking-tight">
              FOR VOTING!
            </h1>
          </div>
          <p className="text-2xl md:text-3xl text-gray-300">
            {selectedGuest?.name} on {selectedPodcast?.name}
          </p>
          <div className="flex items-center justify-center gap-8">
            {selectedGuest && (
              <div className="relative w-32 h-32 md:w-40 md:h-40 rounded-full overflow-hidden border-4 border-white shadow-2xl shadow-white/20">
                <Image src={selectedGuest.image} alt={selectedGuest.name} fill className="object-cover" />
              </div>
            )}
            <ArrowRight className="w-12 h-12 md:w-16 md:h-16 text-white" />
            {selectedPodcast && (
              <div className="relative w-32 h-32 md:w-40 md:h-40 rounded-lg overflow-hidden border-4 border-white shadow-2xl shadow-white/20">
                <Image src={selectedPodcast.image} alt={selectedPodcast.name} fill className="object-cover" />
              </div>
            )}
          </div>
          <div className="flex items-center justify-center gap-3">
            <ThumbsUp className="w-12 h-12 text-white fill-current" />
            <span className="text-4xl font-bold text-white">1,455</span>
          </div>
        </div>
      </div>

      {/* Payment Method Modal */}
      <Dialog open={showPaymentModal} onOpenChange={setShowPaymentModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Please select your payment methode</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <Button
              variant="outline"
              className="w-full justify-start h-12"
              onClick={() => handlePaymentMethodSelect("card")}
            >
              <span className="mr-2">💳</span>
              Card
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start h-12"
              onClick={() => handlePaymentMethodSelect("paypal")}
            >
              <span className="mr-2">P</span>
              PayPal
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start h-12"
              onClick={() => handlePaymentMethodSelect("wallet")}
            >
              Connect Wallet
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start h-12"
              onClick={() => handlePaymentMethodSelect("metamask")}
            >
              <span className="mr-2">🦊</span>
              MetaMask
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start h-12"
              onClick={() => handlePaymentMethodSelect("uniswap")}
            >
              <span className="mr-2">🦄</span>
              Uniswap Extension
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start h-12"
              onClick={() => handlePaymentMethodSelect("phantom")}
            >
              <span className="mr-2">👻</span>
              Phantom
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start h-12"
              onClick={() => handlePaymentMethodSelect("coinbase")}
            >
              <span className="mr-2">⭕</span>
              Coinbase Wallet
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Email Signup Modal */}
      <Dialog open={showEmailModal} onOpenChange={setShowEmailModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Keep in the Loop</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600 mb-4">
            Enter your email to get notifications when new episodes are released
          </p>
          <div className="space-y-4">
            <Input placeholder="Your Name" />
            <Input placeholder="Your Email" type="email" />
            <Button onClick={handleEmailSubmit} className="w-full bg-black hover:bg-gray-800 text-white">
              SEND
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

