import * as React from "react";

/**
 * Custom Slot implementation - merges props from parent to child
 * Alternative to @radix-ui/react-slot
 * Since we are building our own component library, at some point we might remove radix-ui dependencies.
 */

interface SlotProps extends React.HTMLAttributes<HTMLElement> {
  children?: React.ReactNode;
}

/**
 * Merges multiple refs into one callback ref
 */
function composeRefs<T>(...refs: (React.Ref<T> | undefined)[]): React.RefCallback<T> {
  return (node: T) => {
    refs.forEach((ref) => {
      if (typeof ref === "function") {
        ref(node);
      } else if (ref != null) {
        (ref as React.MutableRefObject<T>).current = node;
      }
    });
  };
}

/**
 * Merges event handlers - calls both parent and child handlers
 */
function mergeEventHandlers<E extends React.SyntheticEvent>(
  parentHandler?: (event: E) => void,
  childHandler?: (event: E) => void
) {
  return (event: E) => {
    childHandler?.(event);
    parentHandler?.(event);
  };
}

/**
 * Slot component - passes all props to its single child
 * Used for polymorphic components (e.g., Button that can render as <a>)
 */
export const Slot = React.forwardRef<HTMLElement, SlotProps>(
  ({ children, ...slotProps }, forwardedRef) => {
    // Ensure we have exactly one child
    const childrenArray = React.Children.toArray(children);
    
    if (childrenArray.length !== 1) {
      console.error("Slot expects exactly one child");
      return <>{children}</>;
    }

    const child = childrenArray[0];

    // If child is not a valid React element, return as-is
    if (!React.isValidElement<Record<string, any>>(child)) {
      return <>{children}</>;
    }

    // Merge props from Slot and child
    const mergedProps: any = { ...slotProps };

    // Merge className
    if (slotProps.className || child.props.className) {
      mergedProps.className = [slotProps.className, child.props.className]
        .filter(Boolean)
        .join(" ");
    }

    // Merge style
    if (slotProps.style || child.props.style) {
      mergedProps.style = { ...slotProps.style, ...child.props.style };
    }

    // Merge refs
    if (forwardedRef || child.props.ref) {
      mergedProps.ref = composeRefs(forwardedRef, child.props.ref);
    }

    // Merge event handlers (onClick, onMouseEnter, etc.)
    Object.keys(slotProps).forEach((key) => {
      if (key.startsWith("on") && typeof slotProps[key as keyof typeof slotProps] === "function") {
        const slotHandler = slotProps[key as keyof typeof slotProps] as any;
        const childHandler = child.props[key];
        
        if (typeof childHandler === "function") {
          mergedProps[key] = mergeEventHandlers(slotHandler, childHandler);
        } else {
          mergedProps[key] = slotHandler;
        }
      }
    });

    // Clone the child with merged props
    return React.cloneElement(child, mergedProps);
  }
);

Slot.displayName = "Slot";

