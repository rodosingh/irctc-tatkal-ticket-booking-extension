import React, { createContext, useContext, useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { isEqual } from '../utils';
import defaultSettings from '../defaultSettings';
import { 
  STORAGE_KEY,
  getFormDataFromStorage, 
  saveFormDataToStorage, 
  removeFormDataFromStorage
} from '../apis';

const AppContext = createContext();

export const AppProvider = ({ children }) => {
  const [formData, setFormData] = useState(defaultSettings);
  const [isDirty, setIsDirty] = useState(false);
  const [savedData, setSavedData] = useState(defaultSettings);
  const [isFormLoaded, setIsFormLoaded] = useState(false);
  const [isBookingReady, setIsBookingReady] = useState(true);

  // Handle change for form fields
  const handleChange = (e) => {
    let { name, value, type, checked } = e.target;

    setFormData((prevState) => ({
      ...prevState,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  // Load form data on mount
  useEffect(() => {
    const loadData = async () => {
      try {
        const data = await getFormDataFromStorage();
        if (data) {
          setFormData(data);
          setSavedData(data);
        }
        setIsFormLoaded(true);
      } catch (error) {
        console.error('Failed to load data:', error);
      }
    };
    loadData();
  }, []);

  // Auto Booking can be switched off from outside this page: a booking run
  // does it when it finishes on the payment page or ends a dry run. Follow
  // that here, or the switch would go on showing ON and the next save would
  // switch Auto Booking back on. What is saved is taken over whole, so that
  // the banner and the unsaved-changes marker describe what is stored; of the
  // form only the switch is changed. Details removed elsewhere count as off.
  useEffect(() => {
    const followAutomationStatus = (changes, areaName) => {
      if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
      const stored = changes[STORAGE_KEY].newValue;
      const automationStatus = Boolean(stored && stored.automationStatus);
      setSavedData(stored ? { ...defaultSettings, ...stored } : defaultSettings);
      setFormData((prevState) =>
        (Boolean(prevState.automationStatus) === automationStatus ? prevState : { ...prevState, automationStatus }));
    };
    chrome.storage.onChanged.addListener(followAutomationStatus);
    return () => chrome.storage.onChanged.removeListener(followAutomationStatus);
  }, []);

  // Track unsaved changes after form load
  useEffect(() => {
    if (isFormLoaded) {
      setIsDirty(!isEqual(formData, savedData, ['automationStatus']));
    }
  }, [formData, savedData, isFormLoaded]);

  // Save form data to chrome.storage
  const saveFormData = async () => {
    try {
      await saveFormDataToStorage(formData);
      setSavedData(formData);
      setIsDirty(false);
      return true;
    } catch (error) {
      console.error('Failed to save data:', error);
      return false;
    }
  };

  // Warn user about unsaved changes on page unload
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = ''; // Modern browsers show a default message
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isDirty]);

  const toggleAutomation = async () => {
    try {
      const turningOn = !formData.automationStatus;
      // Switching on saves the form as it stands; it has just been validated.
      // Switching off only flips the switch in what is already saved, so
      // edits that were never saved are not written along with it.
      const updatedData = {
        ...(turningOn ? formData : savedData),
        automationStatus: turningOn,
      };

      // Write first: if that fails the switch must keep showing what is saved.
      await saveFormDataToStorage(updatedData);
      setSavedData(updatedData);
      setFormData((prevState) => ({ ...prevState, automationStatus: turningOn }));
      return true;
    } catch (error) {
      console.error('Failed to toggle automation status:', error);
      return false;
    }
  };

  const resetSettings = async () => {
    try {
      // Remove first: if that fails the page must keep showing what is saved.
      await removeFormDataFromStorage();
    } catch (error) {
      console.error('Failed to reset settings:', error);
      return false;
    }
    setFormData(defaultSettings);
    setSavedData(defaultSettings);
    setIsDirty(false);
    return true;
  };

  return (
    <AppContext.Provider
      value={{
        formData,
        setFormData,
        savedData,
        isDirty,
        saveFormData,
        handleChange,
        toggleAutomation,
        isBookingReady,
        setIsBookingReady,
        resetSettings,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => useContext(AppContext);

AppProvider.propTypes = {
  children: PropTypes.node.isRequired,
};

export default AppContext;
