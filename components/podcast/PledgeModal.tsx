import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Search, ArrowLeft, ArrowRight, DollarSign, Heart, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { mockBeneficiaryOrgs, formatCurrencyDetailed, type BeneficiaryOrg, type Pledge } from "@/utils/mockBeneficiaryData";

interface BeneficiaryAllocation {
  orgId: string;
  orgName: string;
  logo: string;
  allocation: number; // percentage
  amount: number; // dollar amount
}

interface PledgeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nomination: {
    id: string;
    name: string;
    image: string;
    totalPledged: number;
    goalAmount: number;
  };
  podcast: {
    id: string;
    name: string;
    imageUrl: string;
  };
  onPledgeComplete: (pledge: Omit<Pledge, "id" | "createdAt">) => void;
}

const QUICK_AMOUNTS = [5, 10, 25, 50, 100];

export function PledgeModal({ open, onOpenChange, nomination, podcast, onPledgeComplete }: PledgeModalProps) {
  const [step, setStep] = useState(1);
  const [amount, setAmount] = useState(25);
  const [customAmount, setCustomAmount] = useState("");
  const [selectedBeneficiaries, setSelectedBeneficiaries] = useState<BeneficiaryAllocation[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [message, setMessage] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filter beneficiaries based on search
  const filteredBeneficiaries = mockBeneficiaryOrgs.filter(org =>
    org.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    org.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
    org.mission.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Suggested beneficiaries (top 3 by total raised)
  const suggestedBeneficiaries = mockBeneficiaryOrgs
    .sort((a, b) => b.totalRaised - a.totalRaised)
    .slice(0, 3);

  // Reset form when modal opens
  useEffect(() => {
    if (open) {
      setStep(1);
      setAmount(25);
      setCustomAmount("");
      setSelectedBeneficiaries([]);
      setSearchTerm("");
      setMessage("");
      setIsPublic(true);
      setIsSubmitting(false);
    }
  }, [open]);

  // Auto-allocate equally when beneficiaries change
  useEffect(() => {
    if (selectedBeneficiaries.length > 0) {
      const equalAllocation = 100 / selectedBeneficiaries.length;
      setSelectedBeneficiaries(prev => 
        prev.map(ben => ({
          ...ben,
          allocation: equalAllocation,
          amount: (equalAllocation / 100) * amount
        }))
      );
    }
  }, [selectedBeneficiaries.length, amount]);

  const handleAmountChange = (newAmount: number) => {
    setAmount(newAmount);
    setCustomAmount("");
    
    // Update beneficiary amounts
    setSelectedBeneficiaries(prev => 
      prev.map(ben => ({
        ...ben,
        amount: (ben.allocation / 100) * newAmount
      }))
    );
  };

  const handleCustomAmountChange = (value: string) => {
    setCustomAmount(value);
    const numValue = parseFloat(value);
    if (!isNaN(numValue) && numValue > 0) {
      setAmount(numValue);
      // Update beneficiary amounts
      setSelectedBeneficiaries(prev => 
        prev.map(ben => ({
          ...ben,
          amount: (ben.allocation / 100) * numValue
        }))
      );
    }
  };

  const toggleBeneficiary = (org: BeneficiaryOrg) => {
    const isSelected = selectedBeneficiaries.some(ben => ben.orgId === org.id);
    
    if (isSelected) {
      setSelectedBeneficiaries(prev => prev.filter(ben => ben.orgId !== org.id));
    } else {
      setSelectedBeneficiaries(prev => [...prev, {
        orgId: org.id,
        orgName: org.name,
        logo: org.logo,
        allocation: 0, // Will be set by useEffect
        amount: 0 // Will be set by useEffect
      }]);
    }
  };

  const updateAllocation = (orgId: string, newAllocation: number) => {
    const remainingAllocation = 100 - newAllocation;
    const otherBeneficiaries = selectedBeneficiaries.filter(ben => ben.orgId !== orgId);
    
    if (otherBeneficiaries.length === 0) {
      // Only one beneficiary
      setSelectedBeneficiaries(prev => 
        prev.map(ben => ben.orgId === orgId ? {
          ...ben,
          allocation: 100,
          amount: amount
        } : ben)
      );
    } else {
      // Distribute remaining among others
      const equalShare = remainingAllocation / otherBeneficiaries.length;
      
      setSelectedBeneficiaries(prev => 
        prev.map(ben => {
          if (ben.orgId === orgId) {
            return {
              ...ben,
              allocation: newAllocation,
              amount: (newAllocation / 100) * amount
            };
          } else {
            return {
              ...ben,
              allocation: equalShare,
              amount: (equalShare / 100) * amount
            };
          }
        })
      );
    }
  };

  const canProceedToStep2 = amount > 0;
  const canProceedToStep3 = selectedBeneficiaries.length > 0;
  const canSubmit = selectedBeneficiaries.length > 0 && amount > 0;

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setIsSubmitting(true);
    
    // Simulate API call
    await new Promise(resolve => setTimeout(resolve, 2000));

    const pledgeData: Omit<Pledge, "id" | "createdAt"> = {
      amount,
      userId: "current-user", // In real app, get from auth
      userDisplayName: "Current User",
      userAvatar: "/faces/default.jpg",
      podcastId: podcast.id,
      podcastName: podcast.name,
      nominationId: nomination.id,
      nominationName: nomination.name,
      beneficiaries: selectedBeneficiaries.map(ben => ({
        orgId: ben.orgId,
        orgName: ben.orgName,
        allocation: ben.allocation,
        amount: ben.amount
      })),
      message: message.trim() || undefined,
      isPublic
    };

    onPledgeComplete(pledgeData);
    setIsSubmitting(false);
    
    toast({
      title: "🎉 Pledge successful!",
      description: `You've pledged ${formatCurrencyDetailed(amount)} to support ${nomination.name} on ${podcast.name}`,
    });

    onOpenChange(false);
  };

  const renderStep1 = () => (
    <div className="space-y-6">
      <div className="text-center">
        <h3 className="text-lg font-semibold mb-2">How much would you like to pledge?</h3>
        <p className="text-sm text-gray-600">Your pledge helps bring {nomination.name} to {podcast.name}</p>
      </div>

      {/* Amount Input */}
      <div className="space-y-4">
        <div className="relative">
          <DollarSign className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
          <Input
            type="number"
            placeholder="Enter amount"
            value={customAmount}
            onChange={(e) => handleCustomAmountChange(e.target.value)}
            className="pl-10 text-lg h-12"
            min="1"
            step="0.01"
          />
        </div>

        {/* Quick Amounts */}
        <div className="flex flex-wrap gap-2">
          {QUICK_AMOUNTS.map(quickAmount => (
            <Button
              key={quickAmount}
              variant={amount === quickAmount && !customAmount ? "default" : "outline"}
              size="sm"
              onClick={() => handleAmountChange(quickAmount)}
              className="flex-1 min-w-0"
            >
              ${quickAmount}
            </Button>
          ))}
        </div>
      </div>

      {/* Progress towards goal */}
      <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
        <div className="flex justify-between text-sm mb-2">
          <span>Current: {formatCurrencyDetailed(nomination.totalPledged)}</span>
          <span>Goal: {formatCurrencyDetailed(nomination.goalAmount)}</span>
        </div>
        <Progress 
          value={(nomination.totalPledged / nomination.goalAmount) * 100} 
          className="h-2"
        />
        <p className="text-xs text-gray-600 mt-2">
          Your pledge will help reach {Math.round((nomination.totalPledged + amount) / nomination.goalAmount * 100)}% of the goal
        </p>
      </div>
    </div>
  );

  const renderStep2 = () => (
    <div className="space-y-6">
      <div className="text-center">
        <h3 className="text-lg font-semibold mb-2">Choose beneficiary organizations</h3>
        <p className="text-sm text-gray-600">Your {formatCurrencyDetailed(amount)} pledge will be allocated to these organizations</p>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
        <Input
          placeholder="Search organizations..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-10"
        />
      </div>

      {/* Suggested Beneficiaries */}
      {!searchTerm && (
        <div className="space-y-3">
          <h4 className="text-sm font-medium text-gray-700">Suggested Organizations</h4>
          <div className="grid gap-2">
            {suggestedBeneficiaries.map(org => {
              const isSelected = selectedBeneficiaries.some(ben => ben.orgId === org.id);
              const allocation = selectedBeneficiaries.find(ben => ben.orgId === org.id)?.allocation || 0;
              
              return (
                <div
                  key={org.id}
                  className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                    isSelected ? "border-purple-300 bg-purple-50 dark:bg-purple-950" : "border-gray-200 hover:border-gray-300"
                  }`}
                  onClick={() => toggleBeneficiary(org)}
                >
                  <div className="flex items-center gap-3">
                    <Avatar className="w-10 h-10">
                      <AvatarImage src={org.logo} alt={org.name} />
                      <AvatarFallback>{org.name.substring(0, 2)}</AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="font-medium text-sm">{org.name}</p>
                      <p className="text-xs text-gray-600">{org.category}</p>
                    </div>
                  </div>
                  {isSelected && (
                    <Badge variant="secondary">
                      {allocation.toFixed(0)}% • {formatCurrencyDetailed((allocation / 100) * amount)}
                    </Badge>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* All Organizations */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-gray-700">
          {searchTerm ? "Search Results" : "All Organizations"}
        </h4>
        <div className="grid gap-2 max-h-60 overflow-y-auto">
          {filteredBeneficiaries.map(org => {
            const isSelected = selectedBeneficiaries.some(ben => ben.orgId === org.id);
            const allocation = selectedBeneficiaries.find(ben => ben.orgId === org.id)?.allocation || 0;
            
            return (
              <div
                key={org.id}
                className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                  isSelected ? "border-purple-300 bg-purple-50 dark:bg-purple-950" : "border-gray-200 hover:border-gray-300"
                }`}
                onClick={() => toggleBeneficiary(org)}
              >
                <div className="flex items-center gap-3">
                  <Avatar className="w-8 h-8">
                    <AvatarImage src={org.logo} alt={org.name} />
                    <AvatarFallback className="text-xs">{org.name.substring(0, 2)}</AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="font-medium text-sm">{org.name}</p>
                    <p className="text-xs text-gray-600">{org.mission.substring(0, 60)}...</p>
                  </div>
                </div>
                {isSelected && (
                  <Badge variant="secondary" className="text-xs">
                    {allocation.toFixed(0)}%
                  </Badge>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Beneficiaries Allocation */}
      {selectedBeneficiaries.length > 0 && (
        <div className="space-y-3 border-t pt-4">
          <h4 className="text-sm font-medium text-gray-700">Allocation Breakdown</h4>
          {selectedBeneficiaries.map(ben => (
            <div key={ben.orgId} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Avatar className="w-6 h-6">
                  <AvatarImage src={ben.logo} alt={ben.orgName} />
                  <AvatarFallback className="text-xs">{ben.orgName.substring(0, 2)}</AvatarFallback>
                </Avatar>
                <span className="text-sm font-medium">{ben.orgName}</span>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  value={ben.allocation.toFixed(0)}
                  onChange={(e) => updateAllocation(ben.orgId, parseFloat(e.target.value) || 0)}
                  className="w-16 h-8 text-xs text-center"
                  min="0"
                  max="100"
                />
                <span className="text-xs text-gray-600">%</span>
                <Badge variant="outline" className="text-xs">
                  {formatCurrencyDetailed(ben.amount)}
                </Badge>
              </div>
            </div>
          ))}
          <div className="text-xs text-gray-600 bg-gray-50 dark:bg-gray-800 p-2 rounded">
            Total: {selectedBeneficiaries.reduce((sum, ben) => sum + ben.allocation, 0).toFixed(0)}%
          </div>
        </div>
      )}
    </div>
  );

  const renderStep3 = () => (
    <div className="space-y-6">
      <div className="text-center">
        <h3 className="text-lg font-semibold mb-2">Add a message (optional)</h3>
        <p className="text-sm text-gray-600">Share why you&apos;re excited about this nomination</p>
      </div>

      <Textarea
        placeholder="I&apos;m backing this nomination because..."
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        className="min-h-24"
        maxLength={280}
      />
      <p className="text-xs text-gray-500 text-right">{message.length}/280</p>

      <div className="flex items-center space-x-2">
        <Checkbox 
          id="public" 
          checked={isPublic}
          onCheckedChange={(checked) => setIsPublic(checked === true)}
        />
        <Label htmlFor="public" className="text-sm">
          Make my pledge public (your name and message will be visible to others)
        </Label>
      </div>

      {/* Pledge Summary */}
      <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg space-y-3">
        <h4 className="font-medium">Pledge Summary</h4>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span>Total Amount:</span>
            <span className="font-medium">{formatCurrencyDetailed(amount)}</span>
          </div>
          <div className="space-y-1">
            {selectedBeneficiaries.map(ben => (
              <div key={ben.orgId} className="flex justify-between text-xs">
                <span>{ben.orgName}:</span>
                <span>{formatCurrencyDetailed(ben.amount)} ({ben.allocation.toFixed(0)}%)</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <Avatar className="w-10 h-10">
              <AvatarImage src={nomination.image} alt={nomination.name} />
              <AvatarFallback>{nomination.name.substring(0, 2)}</AvatarFallback>
            </Avatar>
            <div>
              <p className="text-lg">Back &quot;{nomination.name}&quot;</p>
              <p className="text-sm text-gray-600 font-normal">for {podcast.name}</p>
            </div>
          </DialogTitle>
          <DialogDescription>
            Step {step} of 3
          </DialogDescription>
        </DialogHeader>

        {/* Progress Bar */}
        <Progress value={(step / 3) * 100} className="h-2" />

        {/* Step Content */}
        <div className="py-4">
          {step === 1 && renderStep1()}
          {step === 2 && renderStep2()}
          {step === 3 && renderStep3()}
        </div>

        {/* Navigation */}
        <div className="flex justify-between pt-4 border-t">
          <Button
            variant="outline"
            onClick={() => step > 1 ? setStep(step - 1) : onOpenChange(false)}
            disabled={isSubmitting}
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            {step > 1 ? "Back" : "Cancel"}
          </Button>
          
          {step < 3 ? (
            <Button
              onClick={() => setStep(step + 1)}
              disabled={step === 1 ? !canProceedToStep2 : !canProceedToStep3}
            >
              Continue
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          ) : (
            <Button
              onClick={handleSubmit}
              disabled={!canSubmit || isSubmitting}
              className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:from-purple-700 hover:to-indigo-700"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Heart className="w-4 h-4 mr-2" />
                  Pledge {formatCurrencyDetailed(amount)}
                </>
              )}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
} 