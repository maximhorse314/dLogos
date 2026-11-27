import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { CheckCircle } from "lucide-react";

interface PodcastersSocialProofProps {
    className?: string;
}

// Mock data for podcaster-specific metrics (in production, this would come from API)
const PODCASTER_METRICS = {
    totalNominations: 12847,
    activePodcasters: 247,
    successfulBookings: 1156
};

export function PodcastersSocialProof({ className = "" }: PodcastersSocialProofProps) {
    const [animatedMetrics, setAnimatedMetrics] = useState({
        totalNominations: 0,
        activePodcasters: 0,
        successfulBookings: 0
    });

    // Animate metrics on mount
    useEffect(() => {
        const duration = 1500; // 1.5 seconds
        const steps = 60;
        const stepDuration = duration / steps;

        let currentStep = 0;
        const interval = setInterval(() => {
            currentStep++;
            const progress = currentStep / steps;
            const easeOut = 1 - Math.pow(1 - progress, 3);

            setAnimatedMetrics({
                totalNominations: Math.floor(PODCASTER_METRICS.totalNominations * easeOut),
                activePodcasters: Math.floor(PODCASTER_METRICS.activePodcasters * easeOut),
                successfulBookings: Math.floor(PODCASTER_METRICS.successfulBookings * easeOut)
            });

            if (currentStep >= steps) {
                clearInterval(interval);
            }
        }, stepDuration);

        return () => clearInterval(interval);
    }, []);

    return (
        <div className={`space-y-6 ${className}`}>

            {/* Quick Stats Bar */}
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.7 }}
                className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4"
            >
                <div className="grid grid-cols-3 gap-4 text-center">
                    <div>
                        <div className="text-2xl font-bold text-white">89%</div>
                        <div className="text-xs text-white/70">Response Rate</div>
                    </div>
                    <div>
                        <div className="text-2xl font-bold text-white">+32%</div>
                        <div className="text-xs text-white/70">Avg Growth</div>
                    </div>
                    <div>
                        <div className="text-2xl font-bold text-white">2.4M</div>
                        <div className="text-xs text-white/70">Monthly Reach</div>
                    </div>
                </div>
            </motion.div>
        </div>
    );
}