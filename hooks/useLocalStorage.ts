import { useState } from "react";

const useLocalStorage = (key: string, initialValue: string) => {
  const [state, setState] = useState(() => {
    // Initialize the state
    try {
      if (typeof window === "undefined") return null;
      const value = window.localStorage.getItem(key);
      // Check if the local storage already has any values,
      // otherwise initialize it with the passed initialValue
      return value ? JSON.parse(value) : initialValue;
    } catch (error) {
      throw error;
    }
  });

  const setValue = (value: string | Function) => {
    if (typeof window === "undefined") return null;
    try {
      // If the passed value is a callback function,
      //  then call it with the existing state.
      const valueToStore = value instanceof Function ? value(state) : value;
      window.localStorage.setItem(key, JSON.stringify(valueToStore));
      setState(value);
    } catch (error) {
      throw error;
    }
  };

  return [state, setValue];
};

export default useLocalStorage;
