export interface AnimationConfig {
  // Main loop animation
  loop: {
    duration: number;
    ease: string;
  };
  
  // Card entry animation
  entry: {
    initial: {
      opacity: number;
      y: number;
      scale: number;
      rotateY: number;
    };
    animate: {
      opacity: number;
      y: number;
      scale: number;
      rotateY: number;
    };
    transition: {
      delay: number;
      duration: number;
      ease: string;
    };
  };
  
  // Hover animation
  hover: {
    scale: number;
    y: number;
    rotateY: number;
    transition: {
      duration: number;
    };
  };
}

export const defaultAnimationConfig: AnimationConfig = {
  loop: {
    duration: 25,
    ease: "linear"
  },
  entry: {
    initial: {
      opacity: 0,
      y: 30,
      scale: 0.8,
      rotateY: -15
    },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      rotateY: 0
    },
    transition: {
      delay: 0.15,
      duration: 0.8,
      ease: "easeOut"
    }
  },
  hover: {
    scale: 1.05,
    y: -5,
    rotateY: 5,
    transition: {
      duration: 0.3
    }
  }
};

export const fastAnimationConfig: AnimationConfig = {
  loop: {
    duration: 6,
    ease: "linear"
  },
  entry: {
    initial: {
      opacity: 0,
      y: 20,
      scale: 0.9,
      rotateY: -10
    },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      rotateY: 0
    },
    transition: {
      delay: 0.1,
      duration: 0.6,
      ease: "easeOut"
    }
  },
  hover: {
    scale: 1.02,
    y: -3,
    rotateY: 3,
    transition: {
      duration: 0.2
    }
  }
};

export const slowAnimationConfig: AnimationConfig = {
  loop: {
    duration: 40,
    ease: "linear"
  },
  entry: {
    initial: {
      opacity: 0,
      y: 40,
      scale: 0.7,
      rotateY: -20
    },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      rotateY: 0
    },
    transition: {
      delay: 0.2,
      duration: 1.0,
      ease: "easeOut"
    }
  },
  hover: {
    scale: 1.08,
    y: -8,
    rotateY: 8,
    transition: {
      duration: 0.4
    }
  }
};

// Additional animation presets for different use cases
export const subtleAnimationConfig: AnimationConfig = {
  loop: {
    duration: 30,
    ease: "linear"
  },
  entry: {
    initial: {
      opacity: 0,
      y: 10,
      scale: 0.95,
      rotateY: -5
    },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      rotateY: 0
    },
    transition: {
      delay: 0.05,
      duration: 0.5,
      ease: "easeOut"
    }
  },
  hover: {
    scale: 1.01,
    y: -2,
    rotateY: 2,
    transition: {
      duration: 0.15
    }
  }
};

export const dramaticAnimationConfig: AnimationConfig = {
  loop: {
    duration: 35,
    ease: "linear"
  },
  entry: {
    initial: {
      opacity: 0,
      y: 50,
      scale: 0.6,
      rotateY: -30
    },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      rotateY: 0
    },
    transition: {
      delay: 0.25,
      duration: 1.2,
      ease: "easeOut"
    }
  },
  hover: {
    scale: 1.1,
    y: -10,
    rotateY: 10,
    transition: {
      duration: 0.5
    }
  }
};
